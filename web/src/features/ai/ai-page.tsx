import { useWorkspace } from '@/features/workspaces/workspace-context';
import { AIAvailability } from './project-ai';
import { AIConversationPanel } from './ai-conversation';

export function AIPage() {
  const { workspace } = useWorkspace();
  return (
    <div className="page-enter ai-page" key={workspace?.id}>
      <div className="page-heading">
        <div>
          <p className="eyebrow">CLARITY FOR THE WORK AHEAD</p>
          <h1>
            CYKEEN AI<span>.</span>
          </h1>
          <p>
            Ask about work you can access in {workspace?.name}. Open a project's AI tab for planning
            and progress intelligence.
          </p>
        </div>
      </div>
      <section className="work-surface project-section ai-panel">
        <AIAvailability>
          {(available) => <AIConversationPanel available={available} />}
        </AIAvailability>
      </section>
    </div>
  );
}
