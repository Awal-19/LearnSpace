import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  AnimatedCount,
  AnimatedProgressBar,
  AppMotionProvider,
  collapseVariants,
  drawerBackdropVariants,
  drawerPanelVariants,
  dropdownVariants,
  flashcardFlipVariants,
  messageVariants,
  modalCardVariants,
  MotionCard,
  PageTransition,
  pageTransitionVariants,
  quizStepVariants,
  roomTileVariants,
  SpeakingBars,
  StaggerContainer,
  staggerContainerVariants,
  StaggerItem,
  staggerItemVariants,
  toastItemVariants,
  TypingDots,
  WorkspaceTransition,
  workspaceTransitionVariants,
} from './motion';

describe('LearnSpace Motion System', () => {
  it('exports the complete set of reusable GPU-friendly variants', () => {
    for (const v of [
      pageTransitionVariants,
      workspaceTransitionVariants,
      drawerBackdropVariants,
      drawerPanelVariants,
      collapseVariants,
      staggerContainerVariants,
      staggerItemVariants,
      dropdownVariants,
      modalCardVariants,
      toastItemVariants,
      messageVariants,
      quizStepVariants,
      flashcardFlipVariants,
      roomTileVariants,
    ]) {
      expect(v).toBeDefined();
      expect(typeof v).toBe('object');
    }
  });

  it('renders page, workspace, stagger, card, progress, counter, and typing primitives accessibly', () => {
    render(
      <AppMotionProvider>
        <PageTransition routeKey="/courses">
          <WorkspaceTransition routeKey="workspace-1">
            <StaggerContainer>
              <StaggerItem>
                <MotionCard>Course Item</MotionCard>
              </StaggerItem>
            </StaggerContainer>
            <AnimatedProgressBar percent={68} label="Course progress" />
            <AnimatedCount value={12} />
            <TypingDots />
            <SpeakingBars active />
          </WorkspaceTransition>
        </PageTransition>
      </AppMotionProvider>,
    );

    expect(screen.getByText('Course Item')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Course progress' })).toHaveAttribute(
      'aria-valuenow',
      '68',
    );
    expect(screen.getByText('12')).toBeInTheDocument();
  });
});
