import { useState, type ReactNode } from 'react';
import { Tooltip as TooltipPrimitive } from 'radix-ui';
import { ArrowUpRight, Check, LoaderCircle, MoreHorizontal, Plus } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox, Field, Radio, Select, Textarea } from '@/components/ui/form-controls';
import { Panel, PanelHeader, DataTable, ItemList, ListItem } from '@/components/ui/surfaces';
import { StatusBadge, PriorityBadge } from '@/components/ui/task-badge';
import { statuses, priorities } from '@/features/tasks/task-meta';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Avatar } from '@/components/ui/avatar';
import { Modal } from '@/components/ui/modal';
import { ConfirmAction } from '@/components/ui/confirm-action';
import { Tooltip } from '@/components/ui/tooltip';
import { EmptyState, ErrorState, Feedback, Skeleton } from '@/components/ui/feedback';
import { Toast, ToastProvider } from '@/components/ui/toast';
import { Pagination } from '@/components/ui/pagination';

const sections = ['Foundations', 'Actions', 'Forms', 'Data display', 'Feedback', 'Overlays'];
const swatches = [
  ['Primary blue', '#2563EB'],
  ['Deep navy', '#101B35'],
  ['Selective coral', '#FF6B6B'],
  ['Canvas', '#F5F7FA'],
  ['Surface', '#FFFFFF'],
  ['Secondary text', '#64748B'],
];

function Section({
  id,
  number,
  title,
  description,
  children,
}: {
  id: string;
  number: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="ds-section" aria-labelledby={`${id}-title`}>
      <div className="ds-section-heading">
        <span>{number}</span>
        <div>
          <h2 id={`${id}-title`}>{title}</h2>
          <p>{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

export function DesignSystemPreview() {
  const [dialog, setDialog] = useState(false);
  const [toast, setToast] = useState(false);
  const [page, setPage] = useState(1);
  const [feedback, setFeedback] = useState('Interactive examples use synthetic data only.');
  return (
    <TooltipPrimitive.Provider delayDuration={200}>
      <ToastProvider>
        <div className="ds-preview" data-preview="CYKEEN_COMPONENT_SHOWCASE_ONLY">
          <a className="skip-link" href="#preview-content">
            Skip to components
          </a>
          <header className="ds-topbar">
            <img src="/brand/cykeen-logo-light.svg" alt="CYKEEN" width="132" height="32" />
            <span>
              <i aria-hidden="true" /> Interface library <b>v1.0</b>
            </span>
          </header>
          <div className="ds-layout">
            <aside className="ds-index">
              <p>DESIGN SYSTEM</p>
              <nav aria-label="Component sections">
                {sections.map((section, index) => (
                  <a key={section} href={`#${section.toLowerCase().replaceAll(' ', '-')}`}>
                    <span>0{index + 1}</span>
                    {section}
                  </a>
                ))}
              </nav>
              <div className="ds-index-note">
                PHASE 2 / BATCH 1<br />
                <strong>Foundations first.</strong>
                <p>A common language for focused teamwork.</p>
              </div>
            </aside>
            <main id="preview-content" tabIndex={-1}>
              <div className="ds-intro">
                <div>
                  <p className="ds-kicker">CYKEEN 2.0 / DESIGN FOUNDATIONS</p>
                  <h1>Clarity in every detail.</h1>
                  <p>A practical system for thoughtful, consistent work.</p>
                </div>
                <span className="ds-internal">Development preview</span>
              </div>
              <p className="ds-notice" role="status">
                {feedback}
              </p>
              <Section
                id="foundations"
                number="01"
                title="Foundations"
                description="Blue leads. Navy anchors. Coral adds a deliberate accent."
              >
                <div className="ds-swatches">
                  {swatches.map(([name, color]) => (
                    <div className="ds-swatch" key={name}>
                      <div style={{ background: color }} />
                      <p>{name}</p>
                      <code>{color}</code>
                    </div>
                  ))}
                </div>
                <Panel className="ds-type-panel">
                  <div>
                    <p className="ds-kicker">TYPOGRAPHY</p>
                    <h3>Clear at every scale.</h3>
                    <p>Familiar sans serif. Readable controls. Useful density.</p>
                    <small>
                      Inter when installed, with Segoe UI and system fallbacks. No remote fonts.
                    </small>
                  </div>
                  <div className="ds-type-scale">
                    <span className="ds-type-title">24 / Section heading</span>
                    <span className="ds-type-body">16 / Body and input text</span>
                    <span className="ds-type-label">14 / Labels and actions</span>
                    <span className="ds-type-caption">12 / Supporting metadata</span>
                  </div>
                </Panel>
              </Section>
              <Section
                id="actions"
                number="02"
                title="Actions"
                description="Clear hierarchy, visible focus and comfortable interaction targets."
              >
                <Panel>
                  <div className="ds-row">
                    <Button
                      id="preview-primary"
                      onClick={() => setFeedback('Example action completed.')}
                    >
                      <Plus aria-hidden="true" />
                      Create item
                    </Button>
                    <Button variant="secondary">Save changes</Button>
                    <Button variant="outline">Preview</Button>
                    <Button variant="ghost">Cancel</Button>
                    <Button variant="destructive">Delete example</Button>
                    <Tooltip label="More example actions">
                      <IconButton aria-label="More example actions">
                        <MoreHorizontal aria-hidden="true" />
                      </IconButton>
                    </Tooltip>
                  </div>
                  <div className="ds-state-grid">
                    <div>
                      <Button data-preview-state="hover">Hover</Button>
                      <small>Hover reference</small>
                    </div>
                    <div>
                      <Button data-preview-state="focus">Focus</Button>
                      <small>Keyboard focus reference</small>
                    </div>
                    <div>
                      <Button data-preview-state="active">Active</Button>
                      <small>Pressed reference</small>
                    </div>
                    <div>
                      <Button disabled>Unavailable</Button>
                      <small>Disabled</small>
                    </div>
                    <div>
                      <Button disabled aria-busy="true">
                        <LoaderCircle className="ds-spin" aria-hidden="true" />
                        Saving…
                      </Button>
                      <small>Loading</small>
                    </div>
                  </div>
                  <p className="ds-help">
                    State references above are fixed examples. The main actions respond to pointer
                    and keyboard input.
                  </p>
                </Panel>
              </Section>
              <Section
                id="forms"
                number="03"
                title="Forms"
                description="Native controls with explicit labels, hints and recoverable errors."
              >
                <Panel>
                  <div className="ds-form-grid">
                    <Field label="Example name" hint="Use a short, recognizable label.">
                      {(props) => <Input {...props} defaultValue="Workspace refresh" />}
                    </Field>
                    <Field label="Example priority">
                      {(props) => (
                        <Select {...props} defaultValue="medium">
                          {priorities.map((priority) => (
                            <option value={priority.value} key={priority.value}>
                              {priority.label}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                    <Field label="Invalid example" error="This is a synthetic validation error.">
                      {(props) => <Input {...props} defaultValue="Example" />}
                    </Field>
                    <Field label="Unavailable field" hint="This example is disabled.">
                      {(props) => <Input {...props} defaultValue="Read-only workflow" disabled />}
                    </Field>
                    <Field label="Example description" hint="No data is sent or stored.">
                      {(props) => <Textarea {...props} placeholder="Add useful context…" />}
                    </Field>
                    <div className="ds-choice-groups">
                      <fieldset>
                        <legend>Notifications</legend>
                        <Checkbox label="Include a summary" defaultChecked />
                        <Checkbox label="Unavailable option" disabled />
                      </fieldset>
                      <fieldset>
                        <legend>Preferred view</legend>
                        <Radio name="preview-view" value="list" label="List" defaultChecked />
                        <Radio name="preview-view" value="board" label="Board" />
                      </fieldset>
                    </div>
                  </div>
                </Panel>
              </Section>
              <Section
                id="data-display"
                number="04"
                title="Data display"
                description="Readable status, compact rows and clear ownership. All examples are synthetic."
              >
                <div className="ds-two-columns">
                  <Panel>
                    <PanelHeader>
                      <div>
                        <h2>State and priority</h2>
                        <p>Labels carry meaning alongside color.</p>
                      </div>
                    </PanelHeader>
                    <div className="ds-badge-row">
                      {statuses.map(({ value }) => (
                        <StatusBadge status={value} key={value} />
                      ))}
                    </div>
                    <div className="ds-badge-row">
                      {priorities.map(({ value }) => (
                        <PriorityBadge priority={value} key={value} />
                      ))}
                    </div>
                    <div className="ds-avatar-row">
                      <Avatar name="Amina Noor" />
                      <Avatar name="Leo Park" />
                      <Avatar name="Maya Chen" />
                      <span>Synthetic collaborators</span>
                    </div>
                  </Panel>
                  <Panel>
                    <PanelHeader>
                      <div>
                        <h2>Content views</h2>
                        <p>One keyboard model across contexts.</p>
                      </div>
                    </PanelHeader>
                    <Tabs defaultValue="overview">
                      <TabsList aria-label="Example content">
                        <TabsTrigger value="overview">Overview</TabsTrigger>
                        <TabsTrigger value="activity">Activity</TabsTrigger>
                        <TabsTrigger value="disabled" disabled>
                          Unavailable
                        </TabsTrigger>
                      </TabsList>
                      <TabsContent value="overview">
                        <ItemList>
                          <ListItem>
                            <span>Launch preparation</span>
                            <StatusBadge status="in_progress" />
                          </ListItem>
                          <ListItem>
                            <span>Member guide</span>
                            <StatusBadge status="review" />
                          </ListItem>
                        </ItemList>
                      </TabsContent>
                      <TabsContent value="activity">
                        <p className="ds-help">Synthetic activity is shown here.</p>
                      </TabsContent>
                    </Tabs>
                  </Panel>
                </div>
                <Panel>
                  <DataTable caption="Synthetic work items">
                    <thead>
                      <tr>
                        <th scope="col">Work item</th>
                        <th scope="col">Status</th>
                        <th scope="col">Owner</th>
                        <th scope="col">Priority</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Prepare launch brief</td>
                        <td>
                          <StatusBadge status="in_progress" />
                        </td>
                        <td>
                          <span className="ds-person">
                            <Avatar name="Amina Noor" />
                            Amina Noor
                          </span>
                        </td>
                        <td>
                          <PriorityBadge priority="high" />
                        </td>
                      </tr>
                      <tr>
                        <td>Review member guide</td>
                        <td>
                          <StatusBadge status="review" />
                        </td>
                        <td>
                          <span className="ds-person">
                            <Avatar name="Leo Park" />
                            Leo Park
                          </span>
                        </td>
                        <td>
                          <PriorityBadge priority="medium" />
                        </td>
                      </tr>
                    </tbody>
                  </DataTable>
                  <div className="ds-pagination">
                    <Pagination
                      page={page}
                      pageCount={3}
                      onPageChange={setPage}
                      label="Example pagination"
                    />
                  </div>
                </Panel>
              </Section>
              <Section
                id="feedback"
                number="05"
                title="Feedback"
                description="Useful next steps for success, waiting, empty results and failure."
              >
                <div className="ds-feedback-stack">
                  <Feedback>
                    <Check size={18} aria-hidden="true" />
                    Synthetic changes saved successfully.
                  </Feedback>
                  <Feedback tone="warning">Review the example details before continuing.</Feedback>
                </div>
                <div className="ds-two-columns">
                  <Panel>
                    <EmptyState
                      title="No items to display"
                      action={
                        <Button
                          variant="outline"
                          onClick={() => setFeedback('Synthetic example created.')}
                        >
                          <Plus aria-hidden="true" />
                          Create example
                        </Button>
                      }
                    >
                      New work will appear here when you add an item.
                    </EmptyState>
                  </Panel>
                  <Panel>
                    <PanelHeader>
                      <div>
                        <h2>Loading state</h2>
                        <p>Structure remains visible while content arrives.</p>
                      </div>
                    </PanelHeader>
                    <div role="status" aria-label="Loading example" className="ds-skeletons">
                      <span className="sr-only">Loading example…</span>
                      <Skeleton className="h-5 w-2/3" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-4/5" />
                    </div>
                    <ErrorState
                      error={new Error('Synthetic request failed. Your work is unchanged.')}
                      retry={() => setFeedback('Synthetic retry requested.')}
                    />
                  </Panel>
                </div>
              </Section>
              <Section
                id="overlays"
                number="06"
                title="Overlays"
                description="Focused decisions with predictable dismissal and focus return."
              >
                <Panel>
                  <div className="ds-row">
                    <Button variant="outline" onClick={() => setDialog(true)}>
                      Open dialog
                      <ArrowUpRight aria-hidden="true" />
                    </Button>
                    <ConfirmAction
                      label="Remove example"
                      description="Only synthetic preview data is affected. No application record will change."
                      action={async () => setFeedback('Synthetic example removed.')}
                    />
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline">Open menu</Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem
                          onSelect={() => setFeedback('Synthetic example selected.')}
                        >
                          View example
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled>Unavailable action</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => setFeedback('Synthetic example pinned.')}>
                          Pin example
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button variant="outline" onClick={() => setToast(true)}>
                      Show notification
                    </Button>
                  </div>
                </Panel>
              </Section>
              <footer className="ds-footer">
                CYKEEN 2.0 <span>Shared foundations / Synthetic examples / Internal review</span>
              </footer>
            </main>
          </div>
          <Modal
            title="Edit example"
            description="Synthetic details for reviewing shared dialog behavior."
            open={dialog}
            onOpenChange={setDialog}
          >
            <div className="ds-dialog-fields">
              <Field label="Dialog name">
                {(props) => <Input {...props} defaultValue="Review launch brief" />}
              </Field>
              <Textarea aria-label="Dialog description" placeholder="Add context…" />
              <div className="ds-row">
                <Button variant="outline" onClick={() => setDialog(false)}>
                  Cancel editing
                </Button>
                <Button
                  onClick={() => {
                    setDialog(false);
                    setToast(true);
                  }}
                >
                  Save example
                </Button>
              </div>
            </div>
          </Modal>
          <Toast title="Example saved" open={toast} onOpenChange={setToast}>
            This notification contains synthetic data only.
          </Toast>
        </div>
      </ToastProvider>
    </TooltipPrimitive.Provider>
  );
}
