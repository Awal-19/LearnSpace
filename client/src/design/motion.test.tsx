import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';
import { ToastProvider, useToast } from './Toast';
import {
  AnimatedCount,
  AnimatedProgressBar,
  AppMotionProvider,
  PageTransition,
  SpeakingBars,
  StaggerContainer,
  StaggerItem,
} from './motion';

function ToastTrigger() {
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() =>
        toast.show({ kind: 'success', title: 'Saved cleanly', description: 'All set.' })
      }
    >
      Trigger toast
    </button>
  );
}

describe('Motion design primitives', () => {
  it('renders AppMotionProvider, PageTransition, and staggered cards', () => {
    render(
      <AppMotionProvider>
        <PageTransition routeKey="/dashboard">
          <StaggerContainer>
            <StaggerItem>
              <div>Widget A</div>
            </StaggerItem>
            <StaggerItem>
              <div>Widget B</div>
            </StaggerItem>
          </StaggerContainer>
        </PageTransition>
      </AppMotionProvider>,
    );

    expect(screen.getByText('Widget A')).toBeInTheDocument();
    expect(screen.getByText('Widget B')).toBeInTheDocument();
  });

  it('clamps AnimatedProgressBar values and exposes accessible progressbar semantics', () => {
    const { rerender } = render(
      <AppMotionProvider>
        <AnimatedProgressBar percent={64.6} label="Daily task progress" />
      </AppMotionProvider>,
    );

    const bar = screen.getByRole('progressbar', { name: 'Daily task progress' });
    expect(bar).toHaveAttribute('aria-valuenow', '65');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');

    rerender(
      <AppMotionProvider>
        <AnimatedProgressBar percent={140} label="Daily task progress" />
      </AppMotionProvider>,
    );
    expect(bar).toHaveAttribute('aria-valuenow', '100');

    rerender(
      <AppMotionProvider>
        <AnimatedProgressBar percent={-10} label="Daily task progress" />
      </AppMotionProvider>,
    );
    expect(bar).toHaveAttribute('aria-valuenow', '0');
  });

  it('renders AnimatedCount and updates smoothly when count changes', () => {
    const { rerender } = render(
      <AppMotionProvider>
        <AnimatedCount value={2} />
      </AppMotionProvider>,
    );
    expect(screen.getByText('2')).toBeInTheDocument();

    rerender(
      <AppMotionProvider>
        <AnimatedCount value={5} />
      </AppMotionProvider>,
    );
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('renders SpeakingBars only when active is true', () => {
    const { container, rerender } = render(
      <AppMotionProvider>
        <SpeakingBars active={false} />
      </AppMotionProvider>,
    );
    expect(container.firstChild).toBeNull();

    rerender(
      <AppMotionProvider>
        <SpeakingBars active />
      </AppMotionProvider>,
    );
    expect(container.querySelectorAll('span')).toHaveLength(4); // outer wrapper + 3 animated bars
  });

  it('opens and closes Modal cleanly with Motion wrapper', async () => {
    const onClose = vi.fn();
    render(
      <AppMotionProvider>
        <Modal open onClose={onClose} title="Study room settings">
          <p>Camera and microphone controls</p>
        </Modal>
      </AppMotionProvider>,
    );

    expect(screen.getByText('Study room settings')).toBeInTheDocument();
    expect(screen.getByText('Camera and microphone controls')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('renders and dismisses animated Toasts cleanly', async () => {
    render(
      <AppMotionProvider>
        <ToastProvider>
          <ToastTrigger />
        </ToastProvider>
      </AppMotionProvider>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Trigger toast' }));
    expect(await screen.findByText('Saved cleanly')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    await waitFor(() => {
      expect(screen.queryByText('Saved cleanly')).not.toBeInTheDocument();
    });
  });
});
