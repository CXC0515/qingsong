import { Trees, ArrowUpRight, ClipboardCheck, Trophy, UsersRound } from 'lucide-react';
import './toolbox.css';
export default function ClassroomToolbox({
  onGrowth,
  onOpenTasks,
  onOpenRewards,
  onOpenNamePicker,
}: {
  onGrowth: () => void;
  onOpenTasks: () => void;
  onOpenRewards: () => void;
  onOpenNamePicker: () => void;
}) {
  const tools = [
    { label: '课堂奖励', Icon: Trees, open: onGrowth },
    { label: '课堂任务', Icon: ClipboardCheck, open: onOpenTasks },
    { label: '课堂抽奖', Icon: Trophy, open: onOpenRewards },
    { label: '随机点名', Icon: UsersRound, open: onOpenNamePicker },
  ];
  return (
    <section className="qs-tools-grid" aria-label="课堂工具箱">
      {tools.map(({ label, Icon, open }) => (
        <button key={label} type="button" onClick={open}>
          <Icon size={42} strokeWidth={1.6} />
          <span>
            {label}
            <ArrowUpRight size={20} />
          </span>
        </button>
      ))}
    </section>
  );
}
