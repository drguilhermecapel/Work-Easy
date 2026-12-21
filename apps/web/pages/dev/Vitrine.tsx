import React, { useState } from 'react';
import { Briefcase, Sparkles } from 'lucide-react';
import BottomSheet from '../../components/ui/BottomSheet';
import StepFlow from '../../components/ui/StepFlow';
import Chips from '../../components/ui/Chips';
import Select from '../../components/ui/Select';
import Tabs from '../../components/ui/Tabs';
import LargeChoice from '../../components/ui/LargeChoice';
import Loading from '../../components/ui/Loading';
import EmptyState from '../../components/ui/EmptyState';
import UiSizeToggle from '../../components/UiSizeToggle';
import { simpleButton, simpleSecondaryButton } from '../../components/ui/classes';
import { vitrine } from '../../copy/comum/kit';

/**
 * The simple kit on one page (plan FD-06), so the owner sees each piece on a phone and the journeys
 * (scripts/journeys/vitrine.mjs) measure it at 390 px, with and without larger text, light and dark. The route exists
 * only in the preview build (VITE_PREVIEW=1); the published site has no such page.
 */
const Vitrine: React.FC = () => {
  const [sheet, setSheet] = useState(false);
  const [what, setWhat] = useState<string | null>(null);
  const [where, setWhere] = useState<string | null>(null);
  const [when, setWhen] = useState<string | null>(null);
  const [tab, setTab] = useState<string>(vitrine.tabs[0].id);
  const [done, setDone] = useState(false);

  return (
    <div className="max-w-lg mx-auto px-4 py-6 space-y-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-gray-800">{vitrine.title}</h1>
        <p className="text-base text-gray-600">{vitrine.intro}</p>
        <UiSizeToggle />
      </header>

      <section className="space-y-3">
        <LargeChoice icon={<Sparkles size={24} />} label={vitrine.whatOptions[0].label} description={vitrine.whatLabel} onClick={() => setSheet(true)} />
        <LargeChoice icon={<Briefcase size={24} />} label={vitrine.whatOptions[1].label} onClick={() => setSheet(true)} />
        <button type="button" className={simpleSecondaryButton} onClick={() => setSheet(true)}>
          {vitrine.sheetOpen}
        </button>
        <BottomSheet
          open={sheet}
          title={vitrine.sheetTitle}
          onClose={() => setSheet(false)}
          footer={
            <button type="button" className={simpleButton} onClick={() => setSheet(false)}>
              {vitrine.action}
            </button>
          }
        >
          <p>{vitrine.sheetText}</p>
        </BottomSheet>
      </section>

      <section aria-labelledby="vitrine-passos" className="space-y-3">
        <h2 id="vitrine-passos" className="text-lg font-bold text-gray-800">
          {vitrine.stepsTitle}
        </h2>
        {done ? (
          <p role="status" className="text-base text-gray-700">
            {vitrine.done}
          </p>
        ) : (
          <StepFlow
            draftKey="vitrine"
            onFinish={() => setDone(true)}
            steps={[
              { id: 'o-que', title: vitrine.whatLabel, canContinue: what !== null, content: <Chips legend={vitrine.whatLabel} hideLegend options={vitrine.whatOptions} value={what} onChange={setWhat} /> },
              { id: 'onde', title: vitrine.whereLabel, canContinue: where !== null, content: <Select label={vitrine.whereLabel} hideLabel options={vitrine.whereOptions} value={where} onChange={setWhere} /> },
              { id: 'quando', title: vitrine.whenLabel, canContinue: when !== null, content: <Chips legend={vitrine.whenLabel} hideLegend options={vitrine.whenOptions} value={when} onChange={setWhen} /> },
            ]}
          />
        )}
      </section>

      <Tabs label={vitrine.title} value={tab} onChange={setTab} items={vitrine.tabs.map(item => ({ id: item.id, label: item.label, content: <p className="text-base text-gray-700">{item.text}</p> }))} />

      <Loading lines={2} />

      <EmptyState title={vitrine.emptyTitle} text={vitrine.emptyText} action={{ label: vitrine.emptyAction, onClick: () => setSheet(true) }} />
    </div>
  );
};

export default Vitrine;
