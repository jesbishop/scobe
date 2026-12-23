import type { ChatMessage } from './ChatView'

/** Include each sent Jev request and its reply, including in-progress edits. */
export function canvasEditHistory(chats: ReadonlyArray<{messages:ChatMessage[]}>):ChatMessage[] {
 return chats.flatMap(chat=>chat.messages.filter((message,index)=>Boolean(message.jevId||message.jev||message.role==='user'&&(message.canvasEditId||chat.messages[index+1]?.jevId))))
}
