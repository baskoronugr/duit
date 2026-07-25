import { Users } from 'lucide-react'

/** Small subtle chip marking a transaction as joint/shared (see E1 spec — tag-and-count-once). */
export function SharedBadge() {
  return (
    <div
      className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-[3px] text-[9.5px] font-bold"
      style={{ background: 'rgba(180,76,246,.16)', color: '#B44CF6' }}
    >
      <Users size={10} strokeWidth={2.4} />
      Shared
    </div>
  )
}
