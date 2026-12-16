export type LegalDocTab = 'terms' | 'privacy' | 'refunds';

export interface LegalSection {
  heading: string;
  body: string[];
}

export interface LegalDocument {
  id: LegalDocTab;
  title: string;
  shortTitle: string;
  path: string;
  summary: string;
  sections: LegalSection[];
}

export const LEGAL_CONFIG = {
  gameName: 'Oyeku Killzone 0',
  studioName: 'Irete Labs',
  engineName: 'OSE Engine',
  plannedDomain: 'oyeku.monster',
  // IMPORTANT: Register this free Gmail address (or replace with a working email you actively check)
  // before submitting for payment compliance review. Do not use @oyeku.monster until the domain & email are live.
  supportEmail: 'oyekukillzone.support@gmail.com',
  lastUpdated: 'December 16, 2026',
  complianceDisclosure:
    'Oyeku Killzone 0 is a skill-based tactical shooter (no real-money betting, no gambling, no crypto/NFTs). All packs, in-game credits/coins, gear, and cosmetics are closed-loop digital game items that are non-transferable, non-withdrawable, and have zero real-world monetary value.',
} as const;

export const LEGAL_DOCUMENTS: Record<LegalDocTab, LegalDocument> = {
  terms: {
    id: 'terms',
    title: 'Terms of Service',
    shortTitle: 'Terms of Service',
    path: '/terms',
    summary:
      'Rules governing access to Oyeku Killzone 0, fair play, and our closed-loop digital items.',
    sections: [
      {
        heading: '1. Overview & Acceptance',
        body: [
          `These Terms of Service govern your access to and use of ${LEGAL_CONFIG.gameName}, developed and operated by ${LEGAL_CONFIG.studioName} on the ${LEGAL_CONFIG.engineName}. By accessing, playing, or creating an Operative callsign in ${LEGAL_CONFIG.gameName}, you agree to these Terms.`,
          `You must be at least 13 years old (or the minimum digital consent age in your jurisdiction) to play. If you are under 18 (or the age of majority where you live), you may only make optional digital purchases with the consent and supervision of a parent or legal guardian.`,
        ],
      },
      {
        heading: '2. Skill-Based Tactical Shooter — No Gambling or Crypto',
        body: [
          `${LEGAL_CONFIG.gameName} is strictly a skill-based top-down tactical shooter for entertainment. Matches, rankings, and missions are determined by player skill and gameplay.`,
          `There is no real-money betting, wagering, casino play, cash-out mechanics, cryptocurrency, blockchain tokens, or NFTs anywhere in ${LEGAL_CONFIG.gameName}.`,
        ],
      },
      {
        heading: '3. Closed-Loop Virtual Items, Packs & Credits',
        body: [
          `Optional digital packs, in-game credits/coins, gear, turrets, season passes, and cosmetic items ("Virtual Items") are licensed to you solely for use inside ${LEGAL_CONFIG.gameName}.`,
          `All Virtual Items are closed-loop digital game content: they are non-transferable, non-withdrawable, cannot be sold, traded, or exchanged outside the game, and carry zero real-world monetary value.`,
          `We may rebalance gameplay stats, item availability, or virtual pricing over time to keep matches fair and enjoyable.`,
        ],
      },
      {
        heading: '4. Operative Accounts & Fair Play',
        body: [
          `You are responsible for keeping your Operative callsign and PIN confidential. Guest play is available without registration; ranked leaderboard persistence uses a player-chosen callsign and PIN.`,
          `Cheating, exploiting bugs, automated bots/aimbots, reverse-engineering server traffic, impersonation, or abusive behavior toward other players may result in leaderboard removal or account suspension without refund.`,
        ],
      },
      {
        heading: '5. Payments & Authorized Merchant of Record',
        body: [
          `When optional paid packs are enabled, checkout, tax calculation, fraud screening, and billing are handled by our authorized third-party payment partner / Merchant of Record. ${LEGAL_CONFIG.studioName} does not collect or store your full payment card or bank credentials.`,
        ],
      },
      {
        heading: '6. Intellectual Property & Liability',
        body: [
          `All game code, artwork, audio, Yoruba-inspired lore, characters, and branding associated with ${LEGAL_CONFIG.gameName}, ${LEGAL_CONFIG.studioName}, and the ${LEGAL_CONFIG.engineName} belong to ${LEGAL_CONFIG.studioName} or its licensors.`,
          `The game is provided "as is" and "as available." To the fullest extent permitted by law, ${LEGAL_CONFIG.studioName} is not liable for indirect or consequential damages, temporary server downtime, or loss of non-monetary virtual progress.`,
        ],
      },
      {
        heading: '7. Contact',
        body: [
          `Questions about these Terms can be sent to ${LEGAL_CONFIG.supportEmail}.`,
        ],
      },
    ],
  },
  privacy: {
    id: 'privacy',
    title: 'Privacy Policy',
    shortTitle: 'Privacy Policy',
    path: '/privacy',
    summary:
      'What data Oyeku Killzone 0 collects to run gameplay, leaderboards, and support—and how to delete it.',
    sections: [
      {
        heading: '1. Data We Collect',
        body: [
          `Gameplay & Profile Data: When you create an Operative account, we store your chosen callsign, a salted cryptographic hash of your PIN (never your plain-text PIN), match statistics (kills, deaths, assists, wins, scores), unlocked items, and progression state.`,
          `Local Browser Storage: Control calibration, audio preferences, onboarding status, and local solo progress are stored in your browser's localStorage/sessionStorage so your settings persist between sessions.`,
          `Payment Information: If you purchase optional packs through our authorized Merchant of Record, billing details (such as name, email, country, and payment method) are processed directly by that payment partner under their privacy policy. ${LEGAL_CONFIG.studioName} receives only order confirmation metadata needed to credit your game account.`,
        ],
      },
      {
        heading: '2. How We Use Information',
        body: [
          `We use your data strictly to operate multiplayer rooms, save your progression, display public leaderboard standings under your chosen callsign, prevent cheating or duplicate fraud, and respond to player support requests.`,
          `We do not sell your personal information to third-party advertisers or data brokers.`,
        ],
      },
      {
        heading: '3. Public Leaderboards',
        body: [
          `If you submit ranked scores using a verified Operative callsign, your callsign and match statistics (score, kills, K/D, wins, and selected operator) are visible on public game leaderboards. Do not use personal real names or sensitive info as your callsign.`,
        ],
      },
      {
        heading: '4. Data Retention & Deletion Requests',
        body: [
          `We retain gameplay profile records while your Operative account remains active or as needed to maintain leaderboard integrity and resolve billing/compliance records.`,
          `To request deletion or export of your Operative profile data, email ${LEGAL_CONFIG.supportEmail} with your callsign and verification details.`,
        ],
      },
      {
        heading: '5. Children & Policy Updates',
        body: [
          `${LEGAL_CONFIG.gameName} is not directed at children under 13. If you believe a child under 13 has created a ranked profile without consent, contact ${LEGAL_CONFIG.supportEmail} and we will remove the record.`,
          `We may update this Privacy Policy as features evolve; the "Last Updated" date reflects the latest version.`,
        ],
      },
    ],
  },
  refunds: {
    id: 'refunds',
    title: 'Refund Policy',
    shortTitle: 'Refund Policy',
    path: '/refunds',
    summary:
      'Clear rules for digital game packs, instant delivery, billing errors, and support resolution.',
    sections: [
      {
        heading: '1. Digital Content & Immediate Delivery',
        body: [
          `All optional purchases in ${LEGAL_CONFIG.gameName}—including Starter Packs, in-game credit packs, cosmetic bundles, and season passes—are digital items fulfilled immediately to your Operative account upon payment confirmation.`,
          `Virtual Items have no real-world cash value, cannot be withdrawn, and cannot be transferred between accounts.`,
        ],
      },
      {
        heading: '2. General Non-Refundable Rule',
        body: [
          `Except where required by applicable consumer protection law in your region, all completed purchases of digital Virtual Items are final once delivered to your account.`,
        ],
      },
      {
        heading: '3. Eligible Exceptions (Billing Errors & Failed Delivery)',
        body: [
          `We will review and resolve valid refund or credit requests in the following cases:`,
          `• Duplicate charge for the same transaction.`,
          `• Verified technical failure where payment succeeded but the pack or credits were never delivered to your Operative account.`,
          `• Unauthorized payment reported promptly, subject to verification by our payment partner.`,
          `• Statutory cooling-off or refund rights required by your local law where the digital items have not been consumed.`,
        ],
      },
      {
        heading: '4. How to Request Help or a Refund',
        body: [
          `Please contact ${LEGAL_CONFIG.supportEmail} (or use the receipt support link provided by our Merchant of Record) within 14 days of the transaction. Include your Operative callsign, approximate purchase date/time, and transaction/receipt ID.`,
          `Initiating an unverified chargeback before contacting support or the Merchant of Record may lead to temporary suspension of the credited Virtual Items while the dispute is investigated.`,
        ],
      },
    ],
  },
};
