import { useRef, useState } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button, IconButton } from './button';
import { Input } from './input';
import { Checkbox, Field, Radio, Select, Textarea } from './form-controls';
import { ConfirmAction } from './confirm-action';
import { Pagination } from './pagination';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './tabs';

describe('shared control contracts', () => {
  it('associates field errors and hints while preserving refs and native form submission', async () => {
    const submit = vi.fn();
    function Form() {
      const input = useRef<HTMLInputElement>(null);
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit(input.current?.value);
          }}
        >
          <Field label="Project name" hint="Use a recognizable name." error="A name is required.">
            {(props) => <Input {...props} ref={input} required />}
          </Field>
          <Button>Save</Button>
          <IconButton aria-label="Focus name" onClick={() => input.current?.focus()}>
            N
          </IconButton>
        </form>
      );
    }
    render(<Form />);
    const input = screen.getByLabelText('Project name');
    expect(input).toHaveAccessibleDescription('Use a recognizable name. A name is required.');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Focus name' }));
    expect(input).toHaveFocus();
    expect(submit).not.toHaveBeenCalled();
    await userEvent.type(input, 'Synthetic launch');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(submit).toHaveBeenCalledExactlyOnceWith('Synthetic launch');
  });

  it('keeps native selection, disabled controls and text area values', async () => {
    render(
      <>
        <Checkbox label="Include summary" />
        <Checkbox label="Unavailable option" disabled />
        <fieldset>
          <legend>View</legend>
          <Radio name="view" value="list" label="List" defaultChecked />
          <Radio name="view" value="board" label="Board" />
        </fieldset>
        <Select aria-label="Priority" defaultValue="medium">
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </Select>
        <Textarea aria-label="Description" />
      </>,
    );
    await userEvent.tab();
    await userEvent.keyboard(' ');
    expect(screen.getByLabelText('Include summary')).toBeChecked();
    await userEvent.click(screen.getByLabelText('Unavailable option'));
    expect(screen.getByLabelText('Unavailable option')).not.toBeChecked();
    await userEvent.click(screen.getByLabelText('Board'));
    expect(screen.getByLabelText('Board')).toBeChecked();
    expect(screen.getByLabelText('List')).not.toBeChecked();
    await userEvent.selectOptions(screen.getByLabelText('Priority'), 'high');
    expect(screen.getByLabelText('Priority')).toHaveValue('high');
    await userEvent.type(screen.getByLabelText('Description'), 'Synthetic details');
    expect(screen.getByLabelText('Description')).toHaveValue('Synthetic details');
  });

  it('preserves slotted link semantics and requires no form submission for icon actions', async () => {
    const activate = vi.fn();
    render(
      <Button asChild variant="outline">
        <a href="#details" onClick={activate}>
          Open details
        </a>
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Open details' });
    expect(link).toHaveAttribute('href', '#details');
    await userEvent.click(link);
    expect(activate).toHaveBeenCalledOnce();
  });

  it('requires confirmation, keeps failures visible and allows a successful retry', async () => {
    const action = vi
      .fn()
      .mockRejectedValueOnce(new Error('Synthetic failure'))
      .mockResolvedValue(undefined);
    render(
      <ConfirmAction
        label="Remove example"
        description="Only synthetic data is affected."
        action={action}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Remove example' });
    await userEvent.click(trigger);
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Remove example?');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(action).not.toHaveBeenCalled();
    await waitFor(() => expect(trigger).toHaveFocus());
    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Synthetic failure');
    expect(screen.getByRole('alertdialog')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(action).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('keeps pagination within its supplied bounds, including an empty result', async () => {
    function Example() {
      const [page, setPage] = useState(1);
      return <Pagination page={page} pageCount={2} onPageChange={setPage} />;
    }
    const { unmount } = render(<Example />);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('status')).toHaveTextContent('Page 2 of 2');
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    unmount();
    const change = vi.fn();
    render(<Pagination page={1} pageCount={0} onPageChange={change} />);
    expect(screen.getByRole('status')).toHaveTextContent('Page 0 of 0');
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(change).not.toHaveBeenCalled();
  });

  it('retains Radix keyboard tab selection and skips disabled tabs', async () => {
    render(
      <Tabs defaultValue="one">
        <TabsList aria-label="Example views">
          <TabsTrigger value="one">Overview</TabsTrigger>
          <TabsTrigger value="disabled" disabled>
            Unavailable
          </TabsTrigger>
          <TabsTrigger value="two">Activity</TabsTrigger>
        </TabsList>
        <TabsContent value="one">Overview panel</TabsContent>
        <TabsContent value="two">Activity panel</TabsContent>
      </Tabs>,
    );
    await userEvent.tab();
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Activity' })).toHaveFocus());
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Activity panel');
  });
});
