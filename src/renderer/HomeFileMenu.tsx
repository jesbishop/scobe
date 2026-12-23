import { Archive, ArchiveRestore, Copy, Download, TextCursorInput, Link2, PenLine, Pin, PinOff, FolderInput, SlidersHorizontal, CirclePlus, ArrowRightLeft, Trash2, Users, AppWindow } from 'lucide-react'
import { VantaLogo } from './icons'

type MenuIcon = React.ComponentType<{ size?: number; strokeWidth?: number }>

/**
 * A file's or folder's menu on Home ("•••" on a card or folder, or right-click): a FILE / FOLDER heading,
 * grouped actions with icons, and the destructive action in red at the end.
 */
export function FileMenuItems({ pinned, onRun, kind = 'file' }: { pinned: boolean; onRun: (action: string) => void; kind?: 'file' | 'folder' | 'archived' }) {
  const item = (action: string, label: React.ReactNode, Icon: MenuIcon, danger = false) =>
    <button role="menuitem" type="button" className={danger ? 'is-danger' : ''} onClick={() => onRun(action)}><Icon size={16} strokeWidth={1.7} /><span>{label}</span></button>
  if (kind === 'folder') return <>
    <div className="home-file-menu-label">Folder</div>
    {item('Share', 'Share…', Users)}
    {item('Copy link', 'Copy Link', Link2)}
    <i className="home-file-menu-sep" />
    {item('Edit', 'Edit…', SlidersHorizontal)}
    {item('Rename', 'Rename…', TextCursorInput)}
    {item('Pin', pinned ? 'Unpin Folder' : 'Pin Folder', pinned ? PinOff : Pin)}
    {item('New folder', 'Create a Folder…', CirclePlus)}
    {item('Move to…', 'Move To…', ArrowRightLeft)}
    <i className="home-file-menu-sep" />
    {item('Delete', 'Delete…', Trash2, true)}
  </>
  // An archived file: the same menu, minus what needs the file open in the workspace; Restore takes Archive's place.
  if (kind === 'archived') return <>
    <div className="home-file-menu-label">File</div>
    {item('Open', <>Edit in <VantaLogo plain height={9} className="home-file-menu-logo" /></>, PenLine)}
    {item('Open in new tab', 'Open in New Tab', AppWindow)}
    {item('Download', 'Download', Download)}
    <i className="home-file-menu-sep" />
    {item('Share', 'Invite People…', Users)}
    {item('Copy link', 'Copy Link', Link2)}
    <i className="home-file-menu-sep" />
    {item('Restore', 'Restore', ArchiveRestore)}
    {item('Delete', 'Delete…', Trash2, true)}
  </>
  return <>
    <div className="home-file-menu-label">File</div>
    {item('Open', <>Edit in <VantaLogo plain height={9} className="home-file-menu-logo" /></>, PenLine)}
    {item('Open in new tab', 'Open in New Tab', AppWindow)}
    {item('Download', 'Download', Download)}
    {item('Duplicate', 'Duplicate', Copy)}
    <i className="home-file-menu-sep" />
    {item('Share', 'Invite People…', Users)}
    {item('Copy link', 'Copy Link', Link2)}
    <i className="home-file-menu-sep" />
    {item('Rename', 'Rename…', TextCursorInput)}
    {item('Pin', pinned ? 'Unpin File' : 'Pin File', pinned ? PinOff : Pin)}
    {item('Move to…', 'Move To…', FolderInput)}
    <i className="home-file-menu-sep" />
    {item('Archive', 'Archive…', Archive, true)}
  </>
}
