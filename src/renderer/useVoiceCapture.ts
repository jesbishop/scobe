import { useCallback, useEffect, useRef, useState } from 'react'
import { amplifyMicrophone } from '../shared/voiceSignal'
import type { TranscriberStatus } from '../shared/jev'

export type VoiceState = 'off' | 'starting' | 'listening' | 'hearing' | 'transcribing' | 'error'

/** Live Scribe transcripts update the draft; only committed phrases execute edits. */
export function useVoiceCapture(onText: (text: string) => void, onPartial?: (text: string) => void) {
  const [state,setState]=useState<VoiceState>('off')
  const [enabled,setEnabled]=useState(false)
  const retryCount=useRef(0)
  const restart=useRef<()=>Promise<void>>(async()=>undefined)
  const [level,setLevel]=useState(0)
  const [error,setError]=useState<string|null>(null)
  const model: TranscriberStatus|null = null
  const handlers=useRef({onText,onPartial});handlers.current={onText,onPartial}
  const generation=useRef(0)
  const resources=useRef<{stream?:MediaStream;ctx?:AudioContext;capture?:AudioWorkletNode;source?:MediaStreamAudioSourceNode;mute?:GainNode;watchdog?:ReturnType<typeof setInterval>;socket?:WebSocket;timer?:ReturnType<typeof setTimeout>}>({})
  const activeRef=useRef(false)
  const cleanup=useCallback(()=>{
    const r=resources.current;resources.current={}
    if(r.timer)clearTimeout(r.timer)
    if(r.watchdog)clearInterval(r.watchdog)
    if(r.capture){r.capture.port.onmessage=null;r.capture.port.close();r.capture.disconnect()}
    r.source?.disconnect();r.mute?.disconnect()
    r.stream?.getTracks().forEach(track=>{track.onended=null})
    if(r.ctx)r.ctx.onstatechange=null
    r.stream?.getTracks().forEach(track=>track.stop())
    if(r.ctx)void r.ctx.close().catch(()=>undefined)
    if(r.socket){r.socket.onclose=null;r.socket.onerror=null;r.socket.onmessage=null;r.socket.close()}
    setLevel(0)
  },[])
  const stop=useCallback(()=>{generation.current++;activeRef.current=false;retryCount.current=0;setEnabled(false);cleanup();setState('off');handlers.current.onPartial?.('')},[cleanup])
  const start=useCallback(async()=>{
    if(activeRef.current)return
    activeRef.current=true;setEnabled(true);const id=++generation.current;setState('starting');setError(null)
    const fail=(message:string,retry=false)=>{if(id!==generation.current)return;generation.current++;activeRef.current=false;cleanup();setError(message);setState('error');if(retry&&retryCount.current<4){const delay=1000*2**retryCount.current++;resources.current.timer=setTimeout(()=>void restart.current(),delay)}}
    try{
      const device=localStorage.getItem('scobe:microphone-device')||''
      const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:{ideal:1},echoCancellation:true,noiseSuppression:false,autoGainControl:true,...(device?{deviceId:{exact:device}}:{})}})
      if(id!==generation.current){stream.getTracks().forEach(t=>t.stop());return}
      resources.current.stream=stream
      const {token}=await window.vanta.speechRealtimeToken()
      if(id!==generation.current)return
      const query=new URLSearchParams({model_id:'scribe_v2_realtime',token,audio_format:'pcm_16000',language_code:'en',commit_strategy:'vad',vad_silence_threshold_secs:'1.2',vad_threshold:'0.3',min_speech_duration_ms:'100',min_silence_duration_ms:'100'})
      const socket=new WebSocket('wss://api.elevenlabs.io/v1/speech-to-text/realtime?'+query)
      resources.current.socket=socket
      resources.current.timer=setTimeout(()=>fail('Live dictation could not connect. Check the microphone settings and ElevenLabs access.'),20000)
      socket.onerror=()=>fail('Live dictation connection failed. Check your internet connection and ElevenLabs Speech to Text access.',true)
      socket.onclose=()=>fail('Live dictation disconnected. Reconnecting…',true)
      socket.onmessage=event=>{
        if(id!==generation.current)return
        let message:{message_type?:string;text?:string;error?:string}
        try{message=JSON.parse(String(event.data))}catch{return}
        if(message.message_type==='session_started'){
          clearTimeout(resources.current.timer);setState('listening');setError(null)
          void (async()=>{
          const ctx=new AudioContext({sampleRate:16000});resources.current.ctx=ctx
          await ctx.audioWorklet.addModule(new URL('./voiceCapture.worklet.js?no-inline',import.meta.url).href)
          if(id!==generation.current)return
          await ctx.resume()
          if(id!==generation.current)return
          const source=ctx.createMediaStreamSource(stream),capture=new AudioWorkletNode(ctx,'scobe-microphone',{numberOfInputs:1,numberOfOutputs:1,channelCount:1}),mute=ctx.createGain();mute.gain.value=0
          Object.assign(resources.current,{source,capture,mute})
          let lastFrame=Date.now()
          ctx.onstatechange=()=>{if(id===generation.current&&ctx.state==='suspended')void ctx.resume().catch(()=>fail('Microphone audio paused. Reconnecting…',true))}
          stream.getTracks().forEach(track=>{track.onended=()=>fail('Microphone input disconnected. Reconnecting…',true)})
          resources.current.watchdog=setInterval(()=>{if(id===generation.current&&Date.now()-lastFrame>10000)fail('Microphone audio stopped. Reconnecting…',true)},2500)
          capture.port.onmessage=(e:MessageEvent<Float32Array>)=>{
            lastFrame=Date.now()
            if(id!==generation.current||socket.readyState!==WebSocket.OPEN)return
            if(socket.bufferedAmount>160000){fail('Live dictation connection is slow. Reconnecting…',true);return}
            const gain=8
            const input=amplifyMicrophone(e.data,gain)
            // AudioContext normally honors 16 kHz; resample if the device chooses another rate.
            const length=Math.round(input.length*16000/ctx.sampleRate),bytes=new Uint8Array(length*2),view=new DataView(bytes.buffer)
            let energy=0
            for(let i=0;i<length;i++){
              const x=i*ctx.sampleRate/16000,a=Math.min(input.length-1,Math.floor(x)),b=Math.min(input.length-1,a+1)
              const value=input[a]+(input[b]-input[a])*(x-a);energy+=value*value
              view.setInt16(i*2,Math.round(value*(value<0?32768:32767)),true)
            }
            const value=Math.min(1,Math.sqrt(energy/Math.max(1,length))/.06);setLevel(value)
            window.dispatchEvent(new CustomEvent('scobe:microphone-signal',{detail:{level:value,label:stream.getAudioTracks()[0]?.label||''}}))
            let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte)
            try { socket.send(JSON.stringify({message_type:'input_audio_chunk',audio_base_64:btoa(binary),sample_rate:16000})) } catch {fail('Live dictation connection interrupted. Reconnecting…',true)}
          }
          source.connect(capture);capture.connect(mute);mute.connect(ctx.destination)
          })().catch(()=>fail('Microphone audio could not continue. Reconnecting…',true))
        }else if(message.message_type==='partial_transcript'){
          if(message.text){setState('hearing');handlers.current.onPartial?.(message.text)}
        }else if(message.message_type==='committed_transcript'){
          const text=message.text?.trim();setState('listening');retryCount.current=0;if(text)handlers.current.onText(text)
        }else if(message.error){
          const recoverable=new Set(['insufficient_audio_activity','insufficient_audio_activity_error','session_time_limit_exceeded','session_time_limit_exceeded_error','transcriber_error','queue_overflow','queue_overflow_error','resource_exhausted','resource_exhausted_error'])
          fail(recoverable.has(message.message_type||'')?'Live dictation interrupted. Reconnecting…':'ElevenLabs live dictation is unavailable. Check Speech to Text permissions and remaining credits in your ElevenLabs account.',recoverable.has(message.message_type||''))
        }
      }
    }catch(e){fail(e instanceof Error?e.message:'Microphone unavailable.')}
  },[cleanup])
  restart.current=start
  useEffect(()=>{
    window.dispatchEvent(new CustomEvent('scobe:microphone-status',{detail:{state,error}}))
  },[state,error])
  useEffect(()=>{const change=()=>{const wasActive=enabled;stop();if(wasActive)void start()};window.addEventListener('scobe:microphone-device',change);return()=>window.removeEventListener('scobe:microphone-device',change)},[start,stop,enabled])
  useEffect(()=>stop,[stop])
  return {state,level,error,model,start,stop,active:enabled}
}
