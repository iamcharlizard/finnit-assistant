import { Field, ObjectType, registerEnumType } from '@nestjs/graphql';

/** The guides of "Configura tu cuenta" (keys shared with the app). */
export enum OnboardingGuide {
  accounts = 'accounts',
  debts = 'debts',
  recurring = 'recurring',
  movements = 'movements',
  settings = 'settings',
  categories = 'categories',
  advisor = 'advisor',
}
registerEnumType(OnboardingGuide, {
  name: 'OnboardingGuide',
  description: 'A guide of the onboarding checklist ("Configura tu cuenta")',
});

/** What happened to a guide. */
export enum OnboardingGuideState {
  seen = 'seen',
  skipped = 'skipped',
  reset = 'reset',
}
registerEnumType(OnboardingGuideState, {
  name: 'OnboardingGuideState',
  description:
    'seen: the user opened the guide; skipped: its step does not apply ("No tengo deudas"); reset: forget both',
});

@ObjectType({
  description:
    "The user's onboarding progress, the same on every device (steps done are worked out from their data)",
})
export class OnboardingProgress {
  @Field(() => [OnboardingGuide], { description: 'Guides the user opened' })
  guidesSeen: OnboardingGuide[];

  @Field(() => [OnboardingGuide], {
    description: 'Guides whose step the user skipped',
  })
  guidesSkipped: OnboardingGuide[];

  @Field({
    nullable: true,
    description: 'When the user hid the checklist on Inicio',
  })
  checklistHiddenAt?: Date;

  @Field({
    nullable: true,
    description: 'When the user first saw the welcome slides',
  })
  welcomeSeenAt?: Date;
}
