import { ChevronRight, Trophy } from 'lucide-react';
import { GlassButton } from '../../components/glass/Glass';

export default function ClassroomToolbox({ onOpenRewards }: { onOpenRewards: () => void }) {
  return <section className="space-y-4 p-4 sm:p-6" aria-labelledby="classroom-toolbox-title">
    <h1 id="classroom-toolbox-title" className="text-xl font-bold">课堂工具箱</h1>
    <GlassButton containerClassName="w-full max-w-xs" className="w-full !justify-start !gap-3 !px-4 !py-4 text-left"
      onClick={onOpenRewards}>
      <Trophy className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="flex-1 text-base font-semibold">课堂抽奖</span>
      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
    </GlassButton>
  </section>;
}
