import type { AppManifest } from '@xploreos/shared';

export const BUNDLED_STARTER_GAMES: AppManifest[] = [
  {
    "slug": "lunchbox-lab",
    "title": "LUNCHBOX LAB",
    "subtitle": "Frankie's Silly Cafeteria Math",
    "runner": "webapp",
    "economyTier": "learn",
    "iconUrl": "/assets/card-lunchbox-lab.jpg",
    "visible": true,
    "earnCoinsPer15Min": 15,
    "dailyEarnCap": 60,
    "maxMilestoneCoinsPerHour": 45,
    "unlockCostCoins": 0,
    "sessionBlockMinutes": 15,
    "webapp": {
      "mode": "local-bundle",
      "entryUrl": "/games/lunchbox-lab/index.html",
      "allowedDomains": []
    }
  },
  {
    "slug": "spell-o-matic",
    "title": "SPELL-O-MATIC",
    "subtitle": "Professor Hoot's Wacky Word Machine",
    "runner": "webapp",
    "economyTier": "learn",
    "iconUrl": "/assets/card-spell-o-matic.jpg",
    "visible": true,
    "earnCoinsPer15Min": 15,
    "dailyEarnCap": 60,
    "maxMilestoneCoinsPerHour": 45,
    "unlockCostCoins": 0,
    "sessionBlockMinutes": 15,
    "webapp": {
      "mode": "local-bundle",
      "entryUrl": "/games/spell-o-matic/index.html",
      "allowedDomains": []
    }
  },
  {
    "slug": "clockwork-bug-bot",
    "title": "BUG BOT CLOCK",
    "subtitle": "Sir Clanks-a-Lot's Time & Logic Quest",
    "runner": "webapp",
    "economyTier": "learn",
    "iconUrl": "/assets/card-bug-bot-clock.jpg",
    "visible": true,
    "earnCoinsPer15Min": 15,
    "dailyEarnCap": 60,
    "maxMilestoneCoinsPerHour": 45,
    "unlockCostCoins": 0,
    "sessionBlockMinutes": 15,
    "webapp": {
      "mode": "local-bundle",
      "entryUrl": "/games/clockwork-bug-bot/index.html",
      "allowedDomains": []
    }
  },
  {
    "slug": "pie-patrol",
    "title": "PIE PATROL",
    "subtitle": "Slapstick Custard Trampoline Arcade!",
    "runner": "webapp",
    "economyTier": "play",
    "iconUrl": "/assets/card-pie-patrol.jpg",
    "visible": true,
    "earnCoinsPer15Min": 0,
    "dailyEarnCap": 0,
    "maxMilestoneCoinsPerHour": 0,
    "unlockCostCoins": 20,
    "sessionBlockMinutes": 15,
    "webapp": {
      "mode": "local-bundle",
      "entryUrl": "/games/pie-patrol/index.html",
      "allowedDomains": []
    }
  }
];
