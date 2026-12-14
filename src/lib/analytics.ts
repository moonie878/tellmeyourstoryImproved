import { posthog } from './posthog'
import { getCurrentUtmData } from './utm'

type AnalyticsEvent =
  | 'xmas_band_click'
  | 'preview_opened'
  | 'upgrade_clicked'
  | 'story_completed'
  | 'export_started'
  | 'export_success'
  | 'customiser_opened'
  | 'design_saved'
  | 'export_blocked'
  | 'editor_top_buttons'
  | 'midway_banner'
  | 'completion_card'
  | 'premium_preview'
  | 'export_gate'
  | 'home_pricing'
  | 'cover_banner'
  | 'story_started'
  | 'question_answered'
  | 'first_question_answered'
  | 'example_story_clicked'
  | 'login_completed'
  | 'login_email_not_confirmed'
  | 'confirmation_resent'
  | 'signup_completed'
  // Tribute video
  | 'tribute_step_reached'
  | 'tribute_preview_started'
  | 'tribute_purchase_clicked'
  | 'tribute_payment_opened'
  | 'tribute_payment_success'
  | 'tribute_payment_verification_failed'
  | 'tribute_payment_error'
  | 'tribute_tier4_download'
   | 'print_book_ordered'
   | 'print_order_resumed'
   | 'upgrade_gate_shown'
   |'story_auto_created'
   |'checkout_from_register'
   | 'lead_magnet_signup'
   | 'christmas_banner_clicked'
   | 'plan_selected'
   | 'christmas_banner_dismissed'
   | 'story_type_selected'
   | 'print_preview_opened'
   | 'storyteller_modal_opened'
   | 'tribute_preview_succeeded'
   | 'tribute_preview_failed'
   | 'tribute_render_failed_before_payment'
   | 'tribute_render_succeeded_before_payment'
   | 'tribute_payment_cancelled'
   | 'storyteller_answered'
   | 'storyteller_opened'
   | 'onboarding_listen_opened'
  | 'onboarding_skipped'
  | 'story_load_failed'
  | 'payment_confirm_waiting'
  | 'gift_link_revisited'
   | 'onboarding_listen_offered'
   | 'home_listen_opened'
   | 'listen_cta_clicked'
  // Storyteller invite (first screen of a new story, invite window)
  | 'storyteller_link_created'
  | 'storyteller_link_edited'
  | 'storyteller_invite_sent'
  | 'invite_screen_shown'
  | 'invite_channel_tapped'
  | 'invite_skipped'
  | 'whose_story_answered'
  | 'answer_together_started'

type AnalyticsValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Record<string, unknown>
  | Array<unknown>

type TrackProperties = Record<string, AnalyticsValue>

export function track(event: AnalyticsEvent, data?: TrackProperties) {
  const utmData = getCurrentUtmData()

  const payload = {
    ...(data || {}),
    ...(utmData || {}),
  }

  console.log('[Analytics]', event, payload)
  posthog.capture(event, payload)
}