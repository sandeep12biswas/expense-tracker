import { Download, Inbox, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Banner } from '../components/ui/Banner';
import { Button } from '../components/ui/Button';
import { DueStatus, type DueState } from '../components/ui/DueStatus';
import { EmptyState } from '../components/ui/EmptyState';
import { Field, SelectField } from '../components/ui/Field';
import { NeedWantBadge } from '../components/ui/NeedWantBadge';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Sheet } from '../components/ui/Sheet';
import { Toast } from '../components/ui/Toast';

/**
 * Every base component in its states, for the screenshot tests (US-010 AC3). Only built when
 * VITE_GALLERY=true (the e2e builds); never part of a production build.
 */
function Specimen({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section
      data-specimen={name}
      className="grid gap-3 rounded-card border border-border bg-surface p-5"
    >
      <h2 className="m-0 text-xs font-semibold tracking-[0.04em] text-ink-3 uppercase">{name}</h2>
      {children}
    </section>
  );
}

const DUE: DueState[] = [
  { kind: 'paid' },
  { kind: 'due-in', days: 3 },
  { kind: 'due-today' },
  { kind: 'overdue' },
  { kind: 'paused' },
  { kind: 'upcoming' },
];

export default function GalleryPage() {
  const [params, setParams] = useSearchParams();
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [nw, setNw] = useState<'default' | 'need' | 'want'>('default');
  const sheetOpen = params.get('open') === 'sheet';

  return (
    <div className="grid gap-4">
      <Specimen name="button">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" icon={<Plus aria-hidden="true" size={16} />}>
            Add expense
          </Button>
          <Button variant="secondary" icon={<Download aria-hidden="true" size={16} />}>
            Export CSV
          </Button>
          <Button variant="text">Cancel</Button>
          <Button variant="destructive" icon={<Trash2 aria-hidden="true" size={16} />}>
            Delete
          </Button>
          <Button variant="primary" disabled>
            Saving…
          </Button>
        </div>
      </Specimen>
      <Specimen name="field">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Description" placeholder="e.g. Vegetables" defaultValue="Big Bazaar" />
          <Field
            label="Amount"
            inputMode="decimal"
            defaultValue="0"
            error="Enter an amount above ₹0"
          />
          <SelectField
            label="Category"
            defaultValue="groceries"
            options={[
              { value: 'groceries', label: 'Groceries' },
              { value: 'rent', label: 'Rent / Housing' },
            ]}
            hint="Category default: NEED"
          />
        </div>
      </Specimen>
      <Specimen name="segmented">
        <SegmentedControl
          label="Transaction type"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
          ]}
        />
        <SegmentedControl
          label="Need or Want"
          variant="outlined"
          value={nw}
          onChange={setNw}
          options={[
            { value: 'default', label: 'Default' },
            { value: 'need', label: 'Need' },
            { value: 'want', label: 'Want' },
          ]}
        />
      </Specimen>
      <Specimen name="badges">
        <div className="flex flex-wrap items-center gap-2">
          <NeedWantBadge kind="need" />
          <NeedWantBadge kind="want" />
          <NeedWantBadge kind="want" overridden />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {DUE.map((state) => (
            <DueStatus key={state.kind} state={state} />
          ))}
        </div>
      </Specimen>
      <Specimen name="banner">
        <Banner tone="info">Credits from this statement will count as January income.</Banner>
        <Banner tone="warning">3 transactions are uncategorized and counted as Want.</Banner>
        <Banner
          tone="error"
          actions={
            <>
              <Button variant="secondary">Rejoin</Button>
              <Button variant="text">Re-create</Button>
            </>
          }
        >
          Household folder not accessible.
        </Banner>
      </Specimen>
      <Specimen name="toast">
        <div className="flex justify-center">
          <Toast
            message="Imported 142 transactions"
            action={{ label: 'Undo import', onClick: () => {} }}
          />
        </div>
      </Specimen>
      <Specimen name="empty-state">
        <EmptyState
          icon={Inbox}
          title="No transactions this month"
          action={<Button variant="primary">Import a statement</Button>}
        >
          Import a statement or add an expense to see where the money goes.
        </EmptyState>
      </Specimen>
      <Button variant="secondary" onClick={() => setParams({ open: 'sheet' })}>
        Open sheet
      </Button>
      <Sheet
        open={sheetOpen}
        title="Add expense"
        onClose={() => setParams({})}
        footer={
          <>
            <Button variant="secondary" className="flex-1" onClick={() => setParams({})}>
              Cancel
            </Button>
            <Button variant="primary" className="flex-[2]">
              Save
            </Button>
          </>
        }
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Amount" inputMode="decimal" defaultValue="456" data-autofocus />
          <Field label="Date" type="date" defaultValue="2027-01-05" />
        </div>
      </Sheet>
    </div>
  );
}
