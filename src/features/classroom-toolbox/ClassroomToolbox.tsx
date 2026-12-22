import { Trees, ChevronRight, ClipboardCheck, Trophy, UsersRound } from 'lucide-react';
import { GlassButton } from '../../components/glass/Glass';

export default function ClassroomToolbox({ onGrowth, onOpenTasks, onOpenRewards, onOpenNamePicker }: {
  onGrowth:()=>void;
  onOpenTasks: () => void;
  onOpenRewards: () => void;
  onOpenNamePicker: () => void;
}) {
  const tools = [
    { label: '课堂奖励', icon: Trees, open: onGrowth },
    { label: '课堂任务', icon: ClipboardCheck, open: onOpenTasks },
    { label: '课堂抽奖', icon: Trophy, open: onOpenRewards },
    { label: '随机点名', icon: UsersRound, open: onOpenNamePicker },
  ];
  return <section className="space-y-4 p-4 sm:p-6" aria-labelledby="classroom-toolbox-title">
    <h1 id="classroom-toolbox-title" className="text-xl font-bold">课堂工具箱</h1>
    <div className="grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-2">
      {tools.map(({ label, icon: Icon, open }) => <GlassButton key={label}
        className="w-full !justify-start !gap-3 !px-4 !py-4 text-left" onClick={open}>
        <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span className="flex-1 text-base font-semibold">{label}</span>
        <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </GlassButton>)}
    </div>
  </section>;
}
