import type { Archetype } from "../engine/types";
import type { Role } from "../engine/pickTypes";

export interface RiftBuild {
  label: string;
  core: string[];
  flex: string[];
  boots: string[];
  start: string[];
}

const BLADE = ["Doran's Blade", "Health Potion"];
const BOW = ["Doran's Bow", "Health Potion"];
const RING = ["Doran's Ring", "Health Potion"];
const SHIELD = ["Doran's Shield", "Health Potion"];
const ATLAS = ["World Atlas", "Health Potion"];

export const ROLE_START: Partial<Record<Role, string[]>> = { support: ATLAS, jungle: ["Scorchclaw Pup", "Health Potion"] };

const ATTACK_SPEED_BOOTS = ["Berserker's Greaves", "Gluttonous Greaves", "Plated Steelcaps", "Mercury's Treads"];
const OMNIVAMP_BOOTS = ["Gluttonous Greaves", "Berserker's Greaves", "Plated Steelcaps", "Mercury's Treads"];
const SWIFT_BOOTS = ["Boots of Swiftness", "Gluttonous Greaves", "Plated Steelcaps", "Mercury's Treads"];
const HASTE_BOOTS = ["Ionian Boots of Lucidity", "Gluttonous Greaves", "Plated Steelcaps", "Mercury's Treads"];
const MAGIC_BOOTS = ["Sorcerer's Shoes", "Ionian Boots of Lucidity", "Mercury's Treads", "Plated Steelcaps"];
const MELEE_BOOTS = ["Plated Steelcaps", "Mercury's Treads", "Ionian Boots of Lucidity", "Boots of Swiftness"];

export const RIFT_BUILDS: Record<string, Partial<Record<Role, RiftBuild[]>>> = {
  Vayne: {
    bot: [
      {
        label: "On-hit",
        core: ["Blade of The Ruined King", "Guinsoo's Rageblade", "Terminus"],
        flex: ["Jak'Sho, The Protean", "Guardian Angel", "Experimental Hexplate", "Kraken Slayer", "Wit's End", "Mercurial Scimitar", "Bloodthirster", "Lord Dominik's Regards", "Mortal Reminder"],
        boots: ["Berserker's Greaves", "Gluttonous Greaves", "Boots of Swiftness", "Plated Steelcaps", "Mercury's Treads"],
        start: BOW,
      },
      {
        label: "Crit burst",
        core: ["Essence Reaver", "Stormrazor", "Infinity Edge"],
        flex: ["Fiendhunter Bolts", "Guardian Angel", "Bloodthirster", "Lord Dominik's Regards", "Mortal Reminder", "Mercurial Scimitar", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: ["Berserker's Greaves", "Boots of Swiftness", "Gluttonous Greaves", "Plated Steelcaps", "Mercury's Treads"],
        start: BLADE,
      },
    ],
  },
  MissFortune: {
    bot: [
      {
        label: "Crit",
        core: ["Bloodthirster", "The Collector", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Rapid Firecannon", "Mortal Reminder", "Edge of Night", "Mercurial Scimitar", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: ["Boots of Swiftness", "Berserker's Greaves", "Gluttonous Greaves", "Plated Steelcaps", "Mercury's Treads"],
        start: BLADE,
      },
      {
        label: "Lethality",
        core: ["Hubris", "The Collector", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Edge of Night", "Guardian Angel", "Youmuu's Ghostblade", "Mortal Reminder", "Bloodthirster", "Axiom Arc", "Serylda's Grudge", "Mercurial Scimitar"],
        boots: SWIFT_BOOTS,
        start: BLADE,
      },
    ],
  },
  Nilah: {
    bot: [
      {
        label: "Collector crit",
        core: ["The Collector", "Infinity Edge", "Lord Dominik's Regards"],
        flex: ["Immortal Shieldbow", "Death's Dance", "Bloodthirster", "Guardian Angel", "Mortal Reminder", "Mercurial Scimitar", "Navori Flickerblade", "Maw of Malmortius", "Fiendhunter Bolts"],
        boots: ["Gluttonous Greaves", "Plated Steelcaps", "Mercury's Treads", "Berserker's Greaves"],
        start: BLADE,
      },
      {
        label: "Yun Tal crit",
        core: ["Yun Tal Wildarrows", "Infinity Edge", "Lord Dominik's Regards"],
        flex: ["Immortal Shieldbow", "Death's Dance", "Bloodthirster", "Navori Flickerblade", "Guardian Angel", "Mortal Reminder", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: ["Gluttonous Greaves", "Plated Steelcaps", "Mercury's Treads", "Berserker's Greaves"],
        start: BLADE,
      },
    ],
  },
  Ezreal: {
    bot: [
      {
        label: "Trinity Force",
        core: ["Trinity Force", "Manamune", "Spear of Shojin"],
        flex: ["Serylda's Grudge", "Endless Hunger", "Guardian Angel", "Frozen Heart", "Maw of Malmortius", "Chempunk Chainsword", "Edge of Night", "Mercurial Scimitar", "Blade of The Ruined King"],
        boots: HASTE_BOOTS,
        start: BOW,
      },
      {
        label: "Essence Reaver",
        core: ["Essence Reaver", "Manamune", "Endless Hunger"],
        flex: ["Serylda's Grudge", "Spear of Shojin", "Guardian Angel", "Maw of Malmortius", "Chempunk Chainsword", "Frozen Heart", "Edge of Night", "Mercurial Scimitar"],
        boots: HASTE_BOOTS,
        start: BOW,
      },
    ],
  },
  Jinx: {
    bot: [
      {
        label: "Hexoptics crit",
        core: ["Hexoptics C44", "Runaan's Hurricane", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Phantom Dancer", "Mercurial Scimitar", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
      {
        label: "Yun Tal crit",
        core: ["Yun Tal Wildarrows", "Runaan's Hurricane", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Mercurial Scimitar", "Hexoptics C44", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
    ],
  },
  Kaisa: {
    bot: [
      {
        label: "On-hit",
        core: ["Kraken Slayer", "Guinsoo's Rageblade", "Terminus"],
        flex: ["Zhonya's Hourglass", "Phantom Dancer", "Nashor's Tooth", "Guardian Angel", "Rabadon's Deathcap", "Wit's End", "Mercurial Scimitar", "Blade of The Ruined King", "Mortal Reminder"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
      {
        label: "Crit",
        core: ["Yun Tal Wildarrows", "Infinity Edge", "Phantom Dancer"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Mercurial Scimitar", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
    ],
  },
  Caitlyn: {
    bot: [
      {
        label: "Crit",
        core: ["Stormrazor", "Infinity Edge", "Hexoptics C44"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Rapid Firecannon", "Mortal Reminder", "The Collector", "Mercurial Scimitar", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
    ],
  },
  Jhin: {
    bot: [
      {
        label: "Hubris crit",
        core: ["Hubris", "The Collector", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Rapid Firecannon", "Guardian Angel", "Phantom Dancer", "Mortal Reminder", "Bloodthirster", "Edge of Night", "Mercurial Scimitar", "Immortal Shieldbow"],
        boots: SWIFT_BOOTS,
        start: BLADE,
      },
    ],
  },
  Ashe: {
    bot: [
      {
        label: "Crit",
        core: ["Hexoptics C44", "Phantom Dancer", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Runaan's Hurricane", "Mercurial Scimitar", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
    ],
  },
  Lucian: {
    bot: [
      {
        label: "Crit",
        core: ["Essence Reaver", "Navori Flickerblade", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "The Collector", "Mortal Reminder", "Immortal Shieldbow", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BLADE,
      },
    ],
  },
  Tristana: {
    bot: [
      {
        label: "Yun Tal crit",
        core: ["Yun Tal Wildarrows", "Infinity Edge", "Navori Flickerblade"],
        flex: ["Lord Dominik's Regards", "Bloodthirster", "Guardian Angel", "Mortal Reminder", "Mercurial Scimitar", "Immortal Shieldbow", "Rapid Firecannon", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
      {
        label: "Collector burst",
        core: ["The Collector", "Navori Flickerblade", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Mercurial Scimitar", "Immortal Shieldbow", "Edge of Night", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
    ],
  },
  Draven: {
    bot: [
      {
        label: "Hubris burst",
        core: ["Hubris", "Hexoptics C44", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "The Collector", "Bloodthirster", "Immortal Shieldbow", "Mortal Reminder", "Mercurial Scimitar", "Rapid Firecannon", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BLADE,
      },
      {
        label: "Lifesteal crit",
        core: ["Bloodthirster", "The Collector", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Immortal Shieldbow", "Hexoptics C44", "Mortal Reminder", "Mercurial Scimitar", "Rapid Firecannon", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BLADE,
      },
    ],
  },
  Samira: {
    bot: [
      {
        label: "Collector crit",
        core: ["The Collector", "Infinity Edge", "Lord Dominik's Regards"],
        flex: ["Immortal Shieldbow", "Bloodthirster", "Guardian Angel", "Endless Hunger", "Mortal Reminder", "Mercurial Scimitar", "Maw of Malmortius", "Death's Dance"],
        boots: ["Gluttonous Greaves", "Plated Steelcaps", "Mercury's Treads", "Berserker's Greaves"],
        start: BLADE,
      },
    ],
  },
  Xayah: {
    bot: [
      {
        label: "Yun Tal crit",
        core: ["Yun Tal Wildarrows", "Navori Flickerblade", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Mercurial Scimitar", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
      {
        label: "Essence Reaver crit",
        core: ["Essence Reaver", "Infinity Edge", "Navori Flickerblade"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "The Collector", "Mercurial Scimitar", "Immortal Shieldbow", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
    ],
  },
  Zeri: {
    bot: [
      {
        label: "Crit",
        core: ["Yun Tal Wildarrows", "Runaan's Hurricane", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Fiendhunter Bolts", "Mortal Reminder", "Immortal Shieldbow", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
    ],
  },
  Sivir: {
    bot: [
      {
        label: "Essence Reaver crit",
        core: ["Essence Reaver", "Infinity Edge", "Navori Flickerblade"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Immortal Shieldbow", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
      {
        label: "Yun Tal crit",
        core: ["Yun Tal Wildarrows", "Infinity Edge", "Navori Flickerblade"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Immortal Shieldbow", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
    ],
  },
  Twitch: {
    bot: [
      {
        label: "Collector crit",
        core: ["The Collector", "Fiendhunter Bolts", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Bloodthirster", "Guardian Angel", "Blade of The Ruined King", "Runaan's Hurricane", "Mortal Reminder", "Hexoptics C44", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
      {
        label: "Yun Tal crit",
        core: ["Yun Tal Wildarrows", "Runaan's Hurricane", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Bloodthirster", "Guardian Angel", "Blade of The Ruined King", "Mortal Reminder", "Fiendhunter Bolts", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
      {
        label: "Ability power",
        core: ["Nashor's Tooth", "Rabadon's Deathcap", "Zhonya's Hourglass"],
        flex: ["Shadowflame", "Void Staff", "Banshee's Veil", "Lich Bane", "Morellonomicon", "Cryptbloom", "Guinsoo's Rageblade"],
        boots: ["Berserker's Greaves", "Sorcerer's Shoes", "Ionian Boots of Lucidity", "Mercury's Treads", "Plated Steelcaps"],
        start: RING,
      },
    ],
  },
  Varus: {
    bot: [
      {
        label: "On-hit",
        core: ["Statikk Shiv", "Guinsoo's Rageblade", "Terminus"],
        flex: ["Jak'Sho, The Protean", "Zhonya's Hourglass", "Guardian Angel", "Nashor's Tooth", "Wit's End", "Mercurial Scimitar", "Blade of The Ruined King", "Lord Dominik's Regards", "Mortal Reminder"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
      {
        label: "Attack damage and health",
        core: ["Yun Tal Wildarrows", "Overlord's Bloodmail", "Runaan's Hurricane"],
        flex: ["Sterak's Gage", "Lord Dominik's Regards", "Guardian Angel", "Mortal Reminder", "Jak'Sho, The Protean", "Wit's End", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
      {
        label: "Lethality",
        core: ["Youmuu's Ghostblade", "Manamune", "Edge of Night"],
        flex: ["Serylda's Grudge", "Hubris", "Axiom Arc", "Guardian Angel", "Maw of Malmortius", "Chempunk Chainsword", "Lord Dominik's Regards", "Mercurial Scimitar"],
        boots: ["Boots of Swiftness", "Ionian Boots of Lucidity", "Plated Steelcaps", "Mercury's Treads"],
        start: BLADE,
      },
    ],
  },
  KogMaw: {
    bot: [
      {
        label: "On-hit",
        core: ["Guinsoo's Rageblade", "Blade of The Ruined King", "Runaan's Hurricane"],
        flex: ["Terminus", "Jak'Sho, The Protean", "Wit's End", "Navori Flickerblade", "Guardian Angel", "Randuin's Omen", "Mercurial Scimitar", "Mortal Reminder"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
    ],
  },
  Aphelios: {
    bot: [
      {
        label: "Collector crit",
        core: ["The Collector", "Infinity Edge", "Lord Dominik's Regards"],
        flex: ["Runaan's Hurricane", "Guardian Angel", "Bloodthirster", "Immortal Shieldbow", "Phantom Dancer", "Mortal Reminder", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: ATTACK_SPEED_BOOTS,
        start: BOW,
      },
      {
        label: "Stormrazor crit",
        core: ["Stormrazor", "Infinity Edge", "Lord Dominik's Regards"],
        flex: ["Phantom Dancer", "Guardian Angel", "Bloodthirster", "Immortal Shieldbow", "Hexoptics C44", "Mortal Reminder", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
    ],
  },
  Smolder: {
    bot: [
      {
        label: "Ability haste",
        core: ["Essence Reaver", "Black Cleaver", "Spear of Shojin"],
        flex: ["Endless Hunger", "Rapid Firecannon", "Guardian Angel", "Infinity Edge", "Chempunk Chainsword", "Overlord's Bloodmail", "Maw of Malmortius", "Mercurial Scimitar"],
        boots: ["Gluttonous Greaves", "Boots of Swiftness", "Plated Steelcaps", "Mercury's Treads"],
        start: BLADE,
      },
    ],
  },
  Yunara: {
    bot: [
      {
        label: "Yun Tal crit",
        core: ["Yun Tal Wildarrows", "Runaan's Hurricane", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Immortal Shieldbow", "Mortal Reminder", "Phantom Dancer", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
      {
        label: "Kraken crit",
        core: ["Kraken Slayer", "Runaan's Hurricane", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Fiendhunter Bolts", "Guardian Angel", "Bloodthirster", "Immortal Shieldbow", "Mortal Reminder", "Mercurial Scimitar", "Maw of Malmortius"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
    ],
  },
  Kalista: {
    bot: [
      {
        label: "On-hit",
        core: ["Statikk Shiv", "Guinsoo's Rageblade", "Terminus"],
        flex: ["Runaan's Hurricane", "Blade of The Ruined King", "Jak'Sho, The Protean", "Guardian Angel", "Wit's End", "Bloodthirster", "Mercurial Scimitar", "Mortal Reminder"],
        boots: OMNIVAMP_BOOTS,
        start: BLADE,
      },
    ],
  },
  Corki: {
    bot: [
      {
        label: "Essence Reaver crit",
        core: ["Essence Reaver", "The Collector", "Infinity Edge"],
        flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Hexoptics C44", "Mortal Reminder", "Immortal Shieldbow", "Maw of Malmortius", "Mercurial Scimitar"],
        boots: OMNIVAMP_BOOTS,
        start: BOW,
      },
      {
        label: "Trinity Force",
        core: ["Trinity Force", "Manamune", "The Collector"],
        flex: ["Infinity Edge", "Lord Dominik's Regards", "Guardian Angel", "Spear of Shojin", "Mortal Reminder", "Maw of Malmortius", "Serylda's Grudge", "Mercurial Scimitar"],
        boots: HASTE_BOOTS,
        start: BOW,
      },
    ],
  },
  Senna: {
    bot: [
      {
        label: "Black Cleaver",
        core: ["Statikk Shiv", "Black Cleaver", "Manamune"],
        flex: ["Infinity Edge", "Rapid Firecannon", "Guardian Angel", "Phantom Dancer", "Hexoptics C44", "Chempunk Chainsword", "Edge of Night", "Maw of Malmortius", "Mercurial Scimitar"],
        boots: SWIFT_BOOTS,
        start: ["Doran's Helm", "Health Potion"],
      },
    ],
  },
  Ziggs: {
    bot: [
      {
        label: "Burst",
        core: ["Luden's Echo", "Shadowflame", "Rabadon's Deathcap"],
        flex: ["Void Staff", "Zhonya's Hourglass", "Horizon Focus", "Banshee's Veil", "Cryptbloom", "Liandry's Torment", "Morellonomicon"],
        boots: MAGIC_BOOTS,
        start: RING,
      },
      {
        label: "Burn",
        core: ["Blackfire Torch", "Archangel's Staff", "Liandry's Torment"],
        flex: ["Rabadon's Deathcap", "Void Staff", "Zhonya's Hourglass", "Banshee's Veil", "Cryptbloom", "Morellonomicon", "Rylai's Crystal Scepter"],
        boots: MAGIC_BOOTS,
        start: RING,
      },
    ],
  },
};

export const SUPPORT_TANK: RiftBuild = {
  label: "Tank support",
  core: ["Locket of the Iron Solari", "Knight's Vow", "Zeke's Convergence"],
  flex: ["Thornmail", "Kaenic Rookern", "Frozen Heart", "Redemption", "Randuin's Omen", "Force of Nature", "Unending Despair", "Jak'Sho, The Protean", "Abyssal Mask"],
  boots: ["Plated Steelcaps", "Mercury's Treads", "Boots of Swiftness", "Ionian Boots of Lucidity"],
  start: ATLAS,
};

export const RIFT_TEMPLATES: Record<Archetype, RiftBuild> = {
  mage_burst: {
    label: "Burst mage",
    core: ["Luden's Echo", "Shadowflame", "Rabadon's Deathcap"],
    flex: ["Zhonya's Hourglass", "Void Staff", "Banshee's Veil", "Stormsurge", "Cryptbloom", "Horizon Focus", "Liandry's Torment", "Morellonomicon"],
    boots: MAGIC_BOOTS,
    start: RING,
  },
  mage_poke: {
    label: "Long-range mage",
    core: ["Luden's Echo", "Shadowflame", "Rabadon's Deathcap"],
    flex: ["Horizon Focus", "Void Staff", "Zhonya's Hourglass", "Cryptbloom", "Banshee's Veil", "Liandry's Torment", "Malignance", "Morellonomicon"],
    boots: MAGIC_BOOTS,
    start: RING,
  },
  mage_dps: {
    label: "Damage over time mage",
    core: ["Blackfire Torch", "Liandry's Torment", "Rabadon's Deathcap"],
    flex: ["Zhonya's Hourglass", "Void Staff", "Rylai's Crystal Scepter", "Banshee's Veil", "Bloodletter's Curse", "Cryptbloom", "Archangel's Staff", "Morellonomicon"],
    boots: MAGIC_BOOTS,
    start: RING,
  },
  ap_assassin: {
    label: "Magic assassin",
    core: ["Lich Bane", "Shadowflame", "Zhonya's Hourglass"],
    flex: ["Rabadon's Deathcap", "Stormsurge", "Void Staff", "Banshee's Veil", "Cryptbloom", "Hextech Rocketbelt", "Hextech Gunblade", "Morellonomicon"],
    boots: MAGIC_BOOTS,
    start: RING,
  },
  ap_bruiser: {
    label: "Magic fighter",
    core: ["Riftmaker", "Liandry's Torment", "Zhonya's Hourglass"],
    flex: ["Rabadon's Deathcap", "Cosmic Drive", "Rylai's Crystal Scepter", "Banshee's Veil", "Void Staff", "Bloodletter's Curse", "Spirit Visage", "Morellonomicon"],
    boots: ["Sorcerer's Shoes", "Plated Steelcaps", "Mercury's Treads", "Ionian Boots of Lucidity"],
    start: RING,
  },
  ap_onhit: {
    label: "Magic on-hit",
    core: ["Nashor's Tooth", "Dusk and Dawn", "Rabadon's Deathcap"],
    flex: ["Shadowflame", "Zhonya's Hourglass", "Void Staff", "Lich Bane", "Banshee's Veil", "Liandry's Torment", "Guinsoo's Rageblade", "Morellonomicon"],
    boots: ["Berserker's Greaves", "Sorcerer's Shoes", "Plated Steelcaps", "Mercury's Treads"],
    start: RING,
  },
  adc_crit: {
    label: "Crit",
    core: ["Yun Tal Wildarrows", "Infinity Edge", "Phantom Dancer"],
    flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Mortal Reminder", "Immortal Shieldbow", "Mercurial Scimitar", "Hexoptics C44", "Navori Flickerblade", "Maw of Malmortius"],
    boots: ATTACK_SPEED_BOOTS,
    start: BLADE,
  },
  adc_onhit: {
    label: "On-hit",
    core: ["Blade of The Ruined King", "Guinsoo's Rageblade", "Terminus"],
    flex: ["Kraken Slayer", "Jak'Sho, The Protean", "Wit's End", "Guardian Angel", "Mercurial Scimitar", "Bloodthirster", "Death's Dance", "Lord Dominik's Regards", "Mortal Reminder"],
    boots: ATTACK_SPEED_BOOTS,
    start: BLADE,
  },
  adc_caster: {
    label: "Ability marksman",
    core: ["Essence Reaver", "The Collector", "Infinity Edge"],
    flex: ["Lord Dominik's Regards", "Guardian Angel", "Bloodthirster", "Navori Flickerblade", "Mortal Reminder", "Serylda's Grudge", "Edge of Night", "Maw of Malmortius", "Mercurial Scimitar"],
    boots: OMNIVAMP_BOOTS,
    start: BLADE,
  },
  ad_assassin: {
    label: "Lethality",
    core: ["Youmuu's Ghostblade", "Hubris", "Serylda's Grudge"],
    flex: ["Edge of Night", "Profane Hydra", "Guardian Angel", "Axiom Arc", "Bastionbreaker", "Maw of Malmortius", "Serpent's Fang", "Chempunk Chainsword", "Mercurial Scimitar"],
    boots: ["Ionian Boots of Lucidity", "Boots of Swiftness", "Plated Steelcaps", "Mercury's Treads"],
    start: BLADE,
  },
  bruiser: {
    label: "Fighter",
    core: ["Black Cleaver", "Sundered Sky", "Sterak's Gage"],
    flex: ["Death's Dance", "Spirit Visage", "Guardian Angel", "Chempunk Chainsword", "Maw of Malmortius", "Blade of The Ruined King", "Overlord's Bloodmail", "Jak'Sho, The Protean", "Endless Hunger"],
    boots: MELEE_BOOTS,
    start: BLADE,
  },
  tank: {
    label: "Tank",
    core: ["Sunfire Aegis", "Unending Despair", "Jak'Sho, The Protean"],
    flex: ["Thornmail", "Kaenic Rookern", "Randuin's Omen", "Spirit Visage", "Frozen Heart", "Force of Nature", "Locket of the Iron Solari", "Knight's Vow", "Abyssal Mask"],
    boots: MELEE_BOOTS,
    start: SHIELD,
  },
  enchanter: {
    label: "Support",
    core: ["Moonstone Renewer", "Redemption", "Staff of Flowing Water"],
    flex: ["Ardent Censer", "Mikael's Blessing", "Locket of the Iron Solari", "Dawncore", "Echoes of Helia", "Shurelya's Battlesong", "Imperial Mandate", "Knight's Vow", "Morellonomicon"],
    boots: ["Ionian Boots of Lucidity", "Boots of Swiftness", "Mercury's Treads", "Plated Steelcaps"],
    start: RING,
  },
};
