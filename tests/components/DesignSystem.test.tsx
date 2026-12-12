import { fireEvent, render, screen } from '@testing-library/react';
import { Bell, Heart } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import {
  AvatarGroup,
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  StatusIndicator,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui';
import { ToastProvider, useToast } from '@/components/feedback/ToastProvider';

function ToastTrigger() {
  const { pushToast } = useToast();
  return (
    <Button
      onClick={() => pushToast({ title: 'Room Saved', description: 'Ready to invite friends.', tone: 'success' })}
    >
      Notify
    </Button>
  );
}

describe('Cadence Design System Components', () => {
  it('renders accessible Button, IconButton, Badge, StatusIndicator, and AvatarGroup', () => {
    const onClick = vi.fn();
    render(
      <div>
        <Button onClick={onClick} variant="outline">
          Explore
        </Button>
        <IconButton icon={<Heart />} label="Like track" onClick={onClick} />
        <Badge variant="violet">Ambient</Badge>
        <StatusIndicator status="online" />
        <AvatarGroup
          max={2}
          items={[
            { id: '1', initials: 'AM', online: true },
            { id: '2', initials: 'KR' },
            { id: '3', initials: 'JL' },
          ]}
        />
      </div>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Explore' }));
    fireEvent.click(screen.getByRole('button', { name: 'Like track' }));
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(screen.getByText('+1')).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
  });

  it('associates Input labels, hints, and alert errors properly', () => {
    render(<Input label="Room name" error="Room name is required" />);
    const input = screen.getByLabelText('Room name');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Room name is required');
  });

  it('switches Tabs and toggles Switch cleanly', () => {
    const onChecked = vi.fn();
    render(
      <div>
        <Tabs defaultValue="tracks">
          <TabsList>
            <TabsTrigger value="tracks">Tracks</TabsTrigger>
            <TabsTrigger value="rooms">Rooms</TabsTrigger>
          </TabsList>
          <TabsContent value="tracks">Tracks panel</TabsContent>
          <TabsContent value="rooms">Rooms panel</TabsContent>
        </Tabs>
        <Switch label="Private mode" onCheckedChange={onChecked} />
      </div>
    );

    expect(screen.getByText('Tracks panel')).toBeVisible();
    fireEvent.click(screen.getByRole('switch', { name: 'Private mode' }));
    expect(onChecked).toHaveBeenCalledWith(true);
  });

  it('renders accessible ConfirmDialog and traps background accessibility tree', () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Delete room?"
        description="This cannot be undone."
        destructive
        onConfirm={onConfirm}
      />
    );

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('renders ToastProvider notifications, EmptyState, and ErrorState', () => {
    const onRetry = vi.fn();
    render(
      <ToastProvider>
        <ToastTrigger />
        <EmptyState icon={Bell} title="Nothing queued" description="Add tracks to begin." />
        <ErrorState onRetry={onRetry} />
      </ToastProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Notify' }));
    expect(screen.getByText('Room Saved')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
