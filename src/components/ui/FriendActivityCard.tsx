import { Link } from 'react-router-dom';
import { Disc3, Radio } from 'lucide-react';
import type { FriendActivityItem } from '@/data/mockUiData';
import { Avatar } from './Avatar';

export function FriendActivityCard({ item }: { item: FriendActivityItem }) {
  return (
    <div className="glass-card flex min-w-0 items-center justify-between gap-3 overflow-hidden rounded-2xl p-3.5 transition hover:border-violet-400/30">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar
          initials={item.initials}
          accent={item.avatarAccent}
          size="sm"
          online={item.isLive}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="truncate text-xs font-semibold text-white">{item.friendName}</p>
            <span className="shrink-0 text-[10px] text-slate-400">{item.timeAgo}</span>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-slate-300">
            <Disc3 className="h-3 w-3 shrink-0 text-violet-400" />
            <span className="truncate">
              {item.trackTitle} &mdash; {item.artistName}
            </span>
          </p>
        </div>
      </div>

      {item.roomName ? (
        <Link
          to="/rooms/demo-midnight-lofi"
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-violet-400/30 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-200 transition hover:bg-violet-500/25"
        >
          <Radio className="h-3 w-3" />
          <span className="hidden sm:inline">{item.roomName}</span>
          <span className="sm:hidden">Join</span>
        </Link>
      ) : (
        <span className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] text-slate-400">
          Solo
        </span>
      )}
    </div>
  );
}
