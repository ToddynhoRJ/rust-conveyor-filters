import type { Kit, KitEntry, KitFilter } from "./kit";

/**
 * Twitch Rivals (Rust Team Battle) base logistics for a 15-player team.
 *
 * Design, in short (the full plan lives in the published page):
 * - Everything that enters the base goes into the Doca (inbox). The Doca's
 *   conveyors sort by family (station "doca"); each room then sorts its own
 *   box by piece (stations "arsenal", "vestiario", "ferramentas").
 * - What no filter takes stays where it is: the Doca keeps the odd items,
 *   the Arsenal box keeps the "other weapons" (the mixed boxes).
 * - Furnace feeds use the site's "perfect smelting" amounts, so a furnace
 *   never holds more ore than it smelts between two conveyor runs.
 * - Refill filters (Abastecer, Kits) use Max as a kanban level: the conveyor
 *   tops the box up to that amount and stops.
 * - Wood keeps a safety stock in the ore box (Min), so the furnaces can't
 *   burn the wood the TC and the builders need.
 *
 * Tiers follow the 2024 timetable: primitive 0-4 h, T1 4-12 h, T2 12-48 h,
 * T3 after 48 h. L96, 8x/16x scopes and silencers were banned in 2025.
 */

const items = (...names: string[]): KitEntry[] =>
  names.map((item) => ({ item }));

// ---------------------------------------------------------------- furnaces

/** Smallest Max that keeps each oven lit between conveyor runs (site data). */
const KEEP_LIT = {
  "furnace.large": {
    wood: 5,
    "metal.ore": 13,
    "sulfur.ore": 24,
    "hq.metal.ore": 7,
  },
  furnace: { wood: 5, "metal.ore": 4, "sulfur.ore": 6, "hq.metal.ore": 3 },
  "electric.furnace": { "metal.ore": 5, "sulfur.ore": 9, "hq.metal.ore": 3 },
  "small.oil.refinery": { wood: 7, "crude.oil": 4 },
} as const;

/** Wood left in the ore box for the TC and the builders. */
const WOOD_SAFETY = 2000;
const WOOD_SAFETY_EARLY = 500;

function feed(
  container: keyof typeof KEEP_LIT,
  ores: string[],
  woodSafety: number,
): KitEntry[] {
  const amounts: Record<string, number> = KEEP_LIT[container];
  return [
    ...(amounts.wood
      ? [{ item: "wood", max: amounts.wood, min: woodSafety }]
      : []),
    ...ores.map((item) => ({ item, max: amounts[item] })),
  ];
}

const SMELTED = ["metal.fragments", "sulfur", "metal.refined", "charcoal"];

// ---------------------------------------------------------------- families

const RAW = ["wood", "metal.ore", "sulfur.ore", "hq.metal.ore", "crude.oil"];

/** Resources category minus raw (furnaces) and boom (gunpowder, explosives). */
const RESOURCES = [
  "stones",
  "metal.fragments",
  "sulfur",
  "metal.refined",
  "charcoal",
  "lowgradefuel",
  "cloth",
  "leather",
  "fat.animal",
  "bone.fragments",
  "plantfiber",
  "scrap",
  "wool",
  "horsedung",
  "fertilizer",
  "paper",
  "can.beans.empty",
  "can.tuna.empty",
  "diesel_barrel",
  "battery.small",
  "skull.human",
  "skull.wolf",
  "nucleus",
];

const BOOM_RESOURCES = ["gunpowder", "explosives"];

// ---------------------------------------------------------------- weapons
// Tiers checked item by item on Rust Labs (craft recipe workbench level).

const AK = ["rifle.ak"];
/** Workbench 3 guns plus the loot-only guns at that level (AK has its own box). */
const TIER3 = [
  "rifle.bolt",
  "rifle.sks",
  "smg.mp5",
  "hmlmg",
  "rifle.lr300",
  "rifle.m39",
  "rifle.l96",
  "lmg.m249",
  "m16a2",
  "minigun",
  "shotgun.spas12",
  "shotgun.m4",
  "pistol.m92",
];
/** Workbench 2 guns plus loot-only pistols and SMGs of that level. */
const TIER2 = [
  "smg.thompson",
  "smg.2",
  "rifle.semiauto",
  "pistol.python",
  "pistol.semiauto",
  "revolver.hc",
  "shotgun.pump",
  "flamethrower",
  "smg.uzi",
  "pistol.prototype17",
];
/** Silencers and the 8x/variable scopes were banned in 2025; kept so strays still sort. */
const ATTACHMENTS = [
  "weapon.mod.holosight",
  "weapon.mod.simplesight",
  "weapon.mod.lasersight",
  "weapon.mod.flashlight",
  "weapon.mod.muzzleboost",
  "weapon.mod.muzzlebrake",
  "weapon.mod.extendedmags",
  "weapon.mod.gascompressionovedrive",
  "weapon.mod.targetingattachment",
  "weapon.mod.small.scope",
  "weapon.mod.8x.scope",
  "weapon.mod.silencer",
  "weapon.mod.oilfiltersilencer",
  "weapon.mod.sodacansilencer",
];
/** Raid weapons, ammo and siege gear: they live in the Boom room, not the Arsenal. */
const BOOM_ARSENAL = [
  "rocket.launcher",
  "multiplegrenadelauncher",
  "homingmissile.launcher",
  "grenade.beancan",
  "grenade.f1",
  "ammo.rocket.basic",
  "ammo.rocket.hv",
  "ammo.rocket.fire",
  "ammo.rocket.seeker",
  "ammo.rifle.explosive",
  "ammo.grenadelauncher.he",
  "ammo.grenadelauncher.buckshot",
  "grenade.molotov",
  // siege weapons (raid tools)
  "catapult",
  "catapult.ammo.explosive",
  "catapult.ammo.incendiary",
  "catapult.ammo.boulder",
  "catapult.ammo.bee",
  "ballista.static",
  "ballista.mounted",
  "ballista.bolt.hammerhead",
  "ballista.bolt.piercer",
  "ballista.bolt.incendiary",
  "ballista.bolt.pitchfork",
  "batteringram",
  "siegetower",
];
const RIFLE_AMMO = ["ammo.rifle", "ammo.rifle.hv", "ammo.rifle.incendiary"];
const PISTOL_AMMO = ["ammo.pistol", "ammo.pistol.hv", "ammo.pistol.fire"];
const SHOTGUN_AMMO = [
  "ammo.shotgun",
  "ammo.shotgun.fire",
  "ammo.shotgun.slug",
  "ammo.handmade.shell",
];
const ARROWS = [
  "arrow.wooden",
  "arrow.hv",
  "arrow.fire",
  "arrow.bone",
  "ammo.nailgun.nails",
];

// ---------------------------------------------------------------- clothing
// One box per body slot. Costumes and horse gear match no filter and stay
// in the Vestiário box.

const HEAD = [
  "metal.facemask",
  "ballistic.helmet",
  "heavy.plate.helmet",
  "coffeecan.helmet",
  "riot.helmet",
  "bucket.helmet",
  "wood.armor.helmet",
  "deer.skull.mask",
  "clatter.helmet",
  "hat.gas.mask",
  "frankensteinmask",
  "mummymask",
  "scarecrowhead",
];
const CHEST = [
  "metal.plate.torso",
  "ballistic.vest",
  "heavy.plate.jacket",
  "roadsign.jacket",
  "wood.armor.jacket",
  "bone.armor.suit",
];
const LEGS = [
  "roadsign.kilt",
  "ballistic.legarmor",
  "heavy.plate.pants",
  "wood.armor.pants",
];
const TOPS = [
  "hoodie",
  "tshirt",
  "tshirt.long",
  "shirt.collared",
  "shirt.tanktop",
  "burlap.shirt",
  "jacket",
  "jacket.snow",
  "attire.hide.vest",
  "attire.hide.helterneck",
  "attire.hide.poncho",
  "bdu.shirt",
];
const PANTS = [
  "pants",
  "pants.shorts",
  "burlap.trousers",
  "attire.hide.pants",
  "attire.hide.skirt",
  "bdu.pants",
];
const GLOVES = [
  "roadsign.gloves",
  "tactical.gloves",
  "woodarmor.gloves",
  "burlap.gloves",
  "burlap.gloves.new",
];
const BOOTS = [
  "shoes.boots",
  "burlap.shoes",
  "attire.hide.boots",
  "boots.frog",
];
const SUITS = [
  "hazmatsuit",
  "halloween.surgeonsuit",
  "attire.ninja.suit",
  "paintballoveralls.suit",
  "attire.egg.suit",
  "attire.bunny.onesie",
  "hazmatsuit_scientist",
  "hazmatsuit_scientist_arctic",
  "hazmatsuit_scientist_naval",
  "hazmatsuit_scientist_nvgm",
  "hazmatsuit_scientist_peacekeeper",
  "oubreak_scientist",
  "scientistsuit_heavy",
  "attire.banditguard",
  "jumpsuit.suit",
  "jumpsuit.suit.blue",
  "jumpsuit.waterwellnpc",
  "diving.wetsuit",
  "diving.mask",
  "diving.fins",
  "diving.tank",
  "diving.tank.double",
];
/** Backpacks, shields, parachute, and the hats and masks worn with armour. */
const ACCESSORIES = [
  "smallbackpack",
  "largebackpack",
  "kriegbackpack",
  "parachute",
  "wooden.shield",
  "reinforced.wooden.shield",
  "metal.shield",
  "nightvisiongoggles",
  "hat.miner",
  "hat.candle",
  "burlap.headwrap",
  "hat.beenie",
  "hat.boonie",
  "hat.cap",
  "hat.wolf",
  "mask.bandana",
  "mask.balaclava",
  "prisonerhood",
];

// ---------------------------------------------------------------- tools

const C4_SATCHEL = ["explosive.timed", "explosive.satchel"];
const FARM_TOOLS = [
  "jackhammer",
  "chainsaw",
  "pickaxe",
  "hatchet",
  "axe.salvaged",
  "icepick.salvaged",
  "stone.pickaxe",
  "stonehatchet",
];

// ---------------------------------------------------------------- kits

const MEDS_BELT: KitEntry[] = [
  { item: "syringe.medical", max: 4 },
  { item: "bandage", max: 3 },
];

function kit(
  slug: string,
  name: string,
  image: string,
  description: string,
  wear: string[],
  belt: KitEntry[],
): KitFilter {
  return {
    slug,
    name,
    image,
    description,
    container: "locker",
    entries: [...wear.map((item) => ({ item, max: 1 })), ...belt],
  };
}

// ---------------------------------------------------------------- the kit

const filter = (f: KitFilter) => f;

export const RIVALS_KIT: Kit = {
  id: "rivals",
  folders: [
    {
      name: "Começo",
      filters: [
        filter({
          slug: "comeco-fornalha",
          name: "Fornalha P",
          image: "furnace",
          container: "furnace",
          description:
            "Doca -> fornalha pequena. Smelt perfeito: só o que ela derrete até a próxima viagem. Deixa 500 de madeira na doca.",
          entries: feed(
            "furnace",
            ["metal.ore", "sulfur.ore", "hq.metal.ore"],
            WOOD_SAFETY_EARLY,
          ),
        }),
        filter({
          slug: "comeco-saida",
          name: "Saída forno",
          image: "metal.fragments",
          description:
            "Fornalha -> Recursos. Tira só o que saiu pronto (fragmento, enxofre, HQM, carvão); minério e madeira ficam.",
          entries: items(...SMELTED),
        }),
        filter({
          slug: "comeco-recursos",
          name: "Recursos",
          image: "metal.fragments",
          station: "doca-comeco",
          description:
            "Doca -> Recursos. Tudo de recurso menos madeira e minério, que ficam na doca pra fornalha.",
          entries: items(...RESOURCES, ...BOOM_RESOURCES),
        }),
        filter({
          slug: "comeco-componentes",
          name: "Componentes",
          image: "gears",
          station: "doca-comeco",
          description:
            "Doca -> Componentes (categoria inteira, mais câmera e computador de mira).",
          entries: [
            { category: "Components" },
            ...items("cctv.camera", "targeting.computer"),
          ],
        }),
        filter({
          slug: "comeco-armas",
          name: "Armas+muni",
          image: "bow.hunting",
          station: "doca-comeco",
          description: "Doca -> Armas e munição, tudo num baú até abrir o T2.",
          entries: [{ category: "Weapons" }, { category: "Ammo" }],
        }),
        filter({
          slug: "comeco-roupas",
          name: "Roupas",
          image: "hoodie",
          station: "doca-comeco",
          description: "Doca -> Roupas, tudo num baú até ter sala de roupa.",
          entries: [{ category: "Clothing" }],
        }),
        filter({
          slug: "comeco-meds",
          name: "Meds+comida",
          image: "bandage",
          station: "doca-comeco",
          description: "Doca -> Remédio e comida.",
          entries: [{ category: "Medical" }, { category: "Food" }],
        }),
        filter({
          slug: "comeco-base",
          name: "Base+ferram.",
          image: "hammer",
          station: "doca-comeco",
          description:
            "Doca -> Ferramentas, construção, itens, elétrica e o resto.",
          entries: [
            { category: "Tools" },
            { category: "Construction" },
            { category: "Items" },
            { category: "Electrical" },
            { category: "Traps" },
            { category: "Fun" },
            { category: "Other" },
          ],
        }),
      ],
    },
    {
      name: "Triagem",
      filters: [
        filter({
          slug: "doca-crus",
          name: "Crus forno",
          image: "sulfur.ore",
          station: "doca",
          description:
            "Doca -> Baú de crus: madeira, minérios e petróleo. As fornalhas puxam daqui.",
          entries: items(...RAW),
        }),
        filter({
          slug: "doca-recursos",
          name: "Recursos",
          image: "metal.fragments",
          station: "doca",
          description:
            "Doca -> Recursos prontos e de farm (fragmento, enxofre, HQM, carvão, pano, couro, sucata...).",
          entries: items(...RESOURCES),
        }),
        filter({
          slug: "doca-componentes",
          name: "Componentes",
          image: "gears",
          station: "doca",
          description:
            "Doca -> Componentes (categoria inteira, mais câmera e computador de mira).",
          entries: [
            { category: "Components" },
            ...items("cctv.camera", "targeting.computer"),
          ],
        }),
        filter({
          slug: "doca-arsenal",
          name: "Arsenal",
          image: "rifle.ak",
          station: "doca",
          description:
            "Doca -> Baú do arsenal (armas e munição). Lá ele separa AK, T3, munição e boom.",
          entries: [{ category: "Weapons" }, { category: "Ammo" }],
        }),
        filter({
          slug: "doca-roupas",
          name: "Roupas",
          image: "hoodie",
          station: "doca",
          description: "Doca -> Baú do vestiário. Lá ele separa por peça.",
          entries: [{ category: "Clothing" }],
        }),
        filter({
          slug: "doca-boom",
          name: "Pólvora+exp.",
          image: "gunpowder",
          station: "doca",
          description: "Doca -> Sala do boom: pólvora e explosivo.",
          entries: items(...BOOM_RESOURCES),
        }),
        filter({
          slug: "doca-ferramentas",
          name: "Ferramentas",
          image: "pickaxe",
          station: "doca",
          description:
            "Doca -> Baú de ferramentas. Lá o C4 e a satchel vão pro boom.",
          entries: [{ category: "Tools" }],
        }),
        filter({
          slug: "doca-meds",
          name: "Meds+comida",
          image: "syringe.medical",
          station: "doca",
          description: "Doca -> Remédio, comida e chá.",
          entries: [{ category: "Medical" }, { category: "Food" }],
        }),
        filter({
          slug: "doca-base",
          name: "Base",
          image: "lock.code",
          station: "doca",
          description:
            "Doca -> Construção, itens, elétrica, armadilhas e o resto.",
          entries: [
            { category: "Construction" },
            { category: "Items" },
            { category: "Electrical" },
            { category: "Traps" },
            { category: "Fun" },
            { category: "Other" },
          ],
        }),
      ],
    },
    {
      name: "Fornalhas",
      filters: [
        filter({
          slug: "forno-grande-enxofre",
          name: "G. enxofre",
          image: "sulfur.ore",
          container: "furnace.large",
          description:
            "Crus -> fornalha grande só de enxofre: 180 minério/min, 30 madeira/min, ~22 carvão/min.",
          entries: feed("furnace.large", ["sulfur.ore"], WOOD_SAFETY),
        }),
        filter({
          slug: "forno-grande-metal",
          name: "G. metal",
          image: "metal.ore",
          container: "furnace.large",
          description:
            "Crus -> fornalha grande só de metal: 90 minério/min, 30 madeira/min, ~22 carvão/min.",
          entries: feed("furnace.large", ["metal.ore"], WOOD_SAFETY),
        }),
        filter({
          slug: "forno-grande-hqm",
          name: "G. HQM",
          image: "hq.metal.ore",
          container: "furnace.large",
          description:
            "Crus -> fornalha grande só de HQM: 45 minério/min, 30 madeira/min.",
          entries: feed("furnace.large", ["hq.metal.ore"], WOOD_SAFETY),
        }),
        filter({
          slug: "forno-carvao",
          name: "G. carvão",
          image: "charcoal",
          container: "furnace.large",
          description:
            "Crus -> fornalha grande só com madeira, pra fazer carvão (~22/min). A pólvora pede 1 carvão por enxofre; a fornalha de enxofre só dá ~0,1. Ligue a fornalha uma vez.",
          entries: feed("furnace.large", [], WOOD_SAFETY),
        }),
        filter({
          slug: "forno-grande-misto",
          name: "G. misto",
          image: "furnace.large",
          container: "furnace.large",
          description:
            "Crus -> fornalha grande com os três minérios. A velocidade se divide entre os minérios; bom pra poucas fornalhas.",
          entries: feed(
            "furnace.large",
            ["metal.ore", "sulfur.ore", "hq.metal.ore"],
            WOOD_SAFETY,
          ),
        }),
        filter({
          slug: "forno-pequena-misto",
          name: "P. misto",
          image: "furnace",
          container: "furnace",
          description:
            "Crus -> fornalha pequena com os três minérios. Gasta a mesma madeira da grande e derrete 5x menos: só no começo.",
          entries: feed(
            "furnace",
            ["metal.ore", "sulfur.ore", "hq.metal.ore"],
            WOOD_SAFETY,
          ),
        }),
        filter({
          slug: "forno-eletrica",
          name: "Elétrica",
          image: "electric.furnace",
          container: "electric.furnace",
          description:
            "Crus -> fornalha elétrica: sem madeira, 3 de energia, não faz carvão. Metal 30/min.",
          entries: feed(
            "electric.furnace",
            ["metal.ore", "sulfur.ore", "hq.metal.ore"],
            0,
          ),
        }),
        filter({
          slug: "forno-refinaria",
          name: "Refinaria",
          image: "small.oil.refinery",
          container: "small.oil.refinery",
          description:
            "Crus -> refinaria: 18 petróleo/min vira 54 combustível/min, 45 madeira/min.",
          entries: feed("small.oil.refinery", ["crude.oil"], WOOD_SAFETY),
        }),
        filter({
          slug: "forno-saida",
          name: "Saída forno",
          image: "metal.fragments",
          description:
            "Fornalha ou refinaria -> Recursos. Só o que saiu pronto; minério e madeira ficam.",
          entries: items(...SMELTED, "lowgradefuel"),
        }),
      ],
    },
    {
      name: "Armas",
      filters: [
        filter({
          slug: "arsenal-ak",
          name: "AK",
          image: "rifle.ak",
          station: "arsenal",
          description: "Arsenal -> baú só de AK.",
          entries: items(...AK),
        }),
        filter({
          slug: "arsenal-t3",
          name: "Tier 3",
          image: "rifle.lr300",
          station: "arsenal",
          description:
            "Arsenal -> baú de tier 3 (bolt, SKS, MP5, LR, M39, M249...). AK tem baú próprio.",
          entries: items(...TIER3),
        }),
        filter({
          slug: "arsenal-t2",
          name: "Tier 2",
          image: "smg.thompson",
          station: "arsenal",
          description:
            "Arsenal -> baú de tier 2 (Thompson, SMG, SAR, Python, pump...). Opcional: sem ele, ficam no baú do arsenal com as outras.",
          entries: items(...TIER2),
        }),
        filter({
          slug: "arsenal-miras",
          name: "Miras",
          image: "weapon.mod.holosight",
          station: "arsenal",
          description: "Arsenal -> baú de miras e acessórios.",
          entries: items(...ATTACHMENTS),
        }),
        filter({
          slug: "arsenal-boom",
          name: "Boom armas",
          image: "rocket.launcher",
          station: "arsenal",
          description:
            "Arsenal -> sala do boom: lança-foguete, granadas, foguetes, munição explosiva, molotov e armas de cerco.",
          entries: items(...BOOM_ARSENAL),
        }),
      ],
      subfolders: [
        {
          name: "Munição",
          filters: [
            filter({
              slug: "arsenal-muni-rifle",
              name: "Rifle 5.56",
              image: "ammo.rifle",
              station: "arsenal",
              description:
                "Arsenal -> munição de rifle (normal, HV e incendiária).",
              entries: items(...RIFLE_AMMO),
            }),
            filter({
              slug: "arsenal-muni-pistola",
              name: "Pistola",
              image: "ammo.pistol",
              station: "arsenal",
              description: "Arsenal -> munição de pistola e SMG.",
              entries: items(...PISTOL_AMMO),
            }),
            filter({
              slug: "arsenal-muni-shotgun",
              name: "Shotgun",
              image: "ammo.shotgun",
              station: "arsenal",
              description: "Arsenal -> cartuchos (inclusive o artesanal).",
              entries: items(...SHOTGUN_AMMO),
            }),
            filter({
              slug: "arsenal-muni-flechas",
              name: "Flechas",
              image: "arrow.wooden",
              station: "arsenal",
              description: "Arsenal -> flechas e pregos.",
              entries: items(...ARROWS),
            }),
          ],
        },
      ],
    },
    {
      name: "Roupas",
      filters: [
        filter({
          slug: "roupa-capacete",
          name: "Capacete",
          image: "metal.facemask",
          station: "vestiario",
          description: "Vestiário -> baú de capacetes e máscaras de armadura.",
          entries: items(...HEAD),
        }),
        filter({
          slug: "roupa-peitoral",
          name: "Peitoral",
          image: "metal.plate.torso",
          station: "vestiario",
          description: "Vestiário -> baú de peitorais e jaquetas de armadura.",
          entries: items(...CHEST),
        }),
        filter({
          slug: "roupa-perneira",
          name: "Perneira",
          image: "roadsign.kilt",
          station: "vestiario",
          description: "Vestiário -> baú de kilts e perneiras.",
          entries: items(...LEGS),
        }),
        filter({
          slug: "roupa-blusa",
          name: "Blusa",
          image: "hoodie",
          station: "vestiario",
          description:
            "Vestiário -> baú de moletons, blusas e camisetas (vão por baixo da armadura).",
          entries: items(...TOPS),
        }),
        filter({
          slug: "roupa-calca",
          name: "Calça",
          image: "pants",
          station: "vestiario",
          description: "Vestiário -> baú de calças.",
          entries: items(...PANTS),
        }),
        filter({
          slug: "roupa-luva",
          name: "Luva",
          image: "roadsign.gloves",
          station: "vestiario",
          description: "Vestiário -> baú de luvas.",
          entries: items(...GLOVES),
        }),
        filter({
          slug: "roupa-bota",
          name: "Bota",
          image: "shoes.boots",
          station: "vestiario",
          description: "Vestiário -> baú de botas e sapatos.",
          entries: items(...BOOTS),
        }),
        filter({
          slug: "roupa-trajes",
          name: "Trajes",
          image: "hazmatsuit",
          station: "vestiario",
          description:
            "Vestiário -> baú de trajes inteiros (hazmat, mergulho).",
          entries: items(...SUITS),
        }),
        filter({
          slug: "roupa-mochila",
          name: "Acessórios",
          image: "largebackpack",
          station: "vestiario",
          description:
            "Vestiário -> mochilas, escudos, paraquedas, visão noturna e chapéus/máscaras de pano.",
          entries: items(...ACCESSORIES),
        }),
      ],
    },
    {
      name: "Ferramentas",
      filters: [
        filter({
          slug: "ferramenta-boom",
          name: "C4+satchel",
          image: "explosive.timed",
          station: "ferramentas",
          description: "Ferramentas -> sala do boom: C4 e satchel.",
          entries: items(...C4_SATCHEL),
        }),
        filter({
          slug: "ferramenta-farm",
          name: "Farm",
          image: "jackhammer",
          station: "ferramentas",
          description:
            "Ferramentas -> baú dos farmers: picaretas, machados, jackhammer e motosserra.",
          entries: items(...FARM_TOOLS),
        }),
      ],
    },
    {
      name: "Abastecer",
      filters: [
        filter({
          slug: "abastecer-tc",
          name: "TC upkeep",
          image: "cupboard.tool",
          container: "cupboard.tool",
          description:
            "Crus e Recursos -> TC. Completa até os 24 espaços: 6k madeira, 10k pedra, 5k fragmento, 300 HQM. Use a mesma tecla nas duas esteiras.",
          entries: [
            { item: "wood", max: 6000 },
            { item: "stones", max: 10000 },
            { item: "metal.fragments", max: 5000 },
            { item: "metal.refined", max: 300 },
          ],
        }),
        filter({
          slug: "abastecer-bancada-t1",
          name: "Bancada T1",
          image: "workbench1",
          container: "box.wooden.large",
          description:
            "Recursos e Componentes -> baú da bancada T1. Repõe até o nível; o crafter nunca fica sem. Mesma tecla nas duas esteiras.",
          entries: [
            { item: "metal.fragments", max: 3000 },
            { item: "wood", max: 2000 },
            { item: "cloth", max: 1000 },
            { item: "leather", max: 500 },
            { item: "lowgradefuel", max: 300 },
            { item: "gunpowder", max: 1000 },
            { item: "scrap", max: 1000 },
            { item: "rope", max: 50 },
            { item: "sewingkit", max: 20 },
            { item: "metalblade", max: 20 },
            { item: "metalpipe", max: 20 },
            { item: "metalspring", max: 20 },
            { item: "gears", max: 20 },
            { item: "roadsigns", max: 40 },
            { item: "tarp", max: 20 },
            { item: "blueprintfragment", max: 100 },
          ],
        }),
        filter({
          slug: "abastecer-bancada-t2",
          name: "Bancada T2",
          image: "workbench2",
          container: "box.wooden.large",
          description:
            "Recursos e Componentes -> baú da bancada T2. Mais estoque e os corpos de SMG e semi.",
          entries: [
            { item: "metal.fragments", max: 5000 },
            { item: "wood", max: 2000 },
            { item: "cloth", max: 1000 },
            { item: "leather", max: 500 },
            { item: "metal.refined", max: 200 },
            { item: "lowgradefuel", max: 500 },
            { item: "gunpowder", max: 2000 },
            { item: "scrap", max: 1000 },
            { item: "rope", max: 50 },
            { item: "sewingkit", max: 40 },
            { item: "metalblade", max: 20 },
            { item: "metalpipe", max: 40 },
            { item: "metalspring", max: 40 },
            { item: "gears", max: 40 },
            { item: "roadsigns", max: 40 },
            { item: "sheetmetal", max: 40 },
            { item: "tarp", max: 20 },
            { item: "semibody", max: 10 },
            { item: "smgbody", max: 10 },
            { item: "techparts", max: 20 },
            { item: "blueprintpage", max: 100 },
          ],
        }),
        filter({
          slug: "abastecer-bancada-t3",
          name: "Bancada T3",
          image: "workbench3",
          container: "box.wooden.large",
          description:
            "Recursos e Componentes -> baú da bancada T3: HQM, corpos de rifle e o resto.",
          entries: [
            { item: "metal.fragments", max: 5000 },
            { item: "wood", max: 2000 },
            { item: "cloth", max: 1000 },
            { item: "leather", max: 500 },
            { item: "metal.refined", max: 500 },
            { item: "lowgradefuel", max: 500 },
            { item: "gunpowder", max: 3000 },
            { item: "scrap", max: 1000 },
            { item: "sewingkit", max: 40 },
            { item: "metalpipe", max: 40 },
            { item: "metalspring", max: 40 },
            { item: "gears", max: 40 },
            { item: "roadsigns", max: 40 },
            { item: "sheetmetal", max: 40 },
            { item: "tarp", max: 20 },
            { item: "riflebody", max: 10 },
            { item: "semibody", max: 10 },
            { item: "smgbody", max: 10 },
            { item: "techparts", max: 30 },
            { item: "blueprintbook", max: 100 },
          ],
        }),
        filter({
          slug: "abastecer-quimica",
          name: "Química",
          image: "gunpowder",
          container: "box.wooden.large",
          description:
            "Recursos -> baú ao lado da mesa de mistura (esteira não entra na mesa). Mesa: 20 enxofre + 20 carvão = 10 pólvora; à mão gasta 30 carvão. Feita por jogador conta pro prêmio.",
          entries: [
            { item: "sulfur", max: 5000 },
            { item: "charcoal", max: 5000 },
            { item: "lowgradefuel", max: 300 },
            { item: "metal.fragments", max: 1000 },
          ],
        }),
        filter({
          slug: "abastecer-reciclar",
          name: "Reciclar",
          image: "propanetank",
          description:
            "Componentes -> baú de reciclar. Só manda o que passa do estoque (Min): o baú de componentes nunca fica abaixo disso.",
          entries: [
            { item: "propanetank" },
            { item: "tarp", min: 40 },
            { item: "rope", min: 100 },
            { item: "sewingkit", min: 60 },
            { item: "metalblade", min: 40 },
            { item: "roadsigns", min: 100 },
            { item: "sheetmetal", min: 100 },
            { item: "metalpipe", min: 100 },
            { item: "gears", min: 100 },
            { item: "metalspring", min: 100 },
            { item: "semibody", min: 20 },
            { item: "smgbody", min: 20 },
            { item: "riflebody", min: 20 },
            { item: "techparts", min: 100 },
            { item: "fuse", min: 10 },
            { item: "ducttape" },
            { item: "glue" },
            { item: "bleach" },
            { item: "sticks" },
          ],
        }),
      ],
    },
    {
      name: "Kits",
      filters: [
        kit(
          "kit-ak",
          "Kit AK",
          "rifle.ak",
          "Esteira -> armário (cada adaptador enche 1 dos 3 kits do locker). Kit T3 (depois de 48 h). Mantém 1 kit AK completo: máscara, peitoral, kilt, moletom, calça, luva, bota, AK, 256 balas e remédio.",
          [
            "metal.facemask",
            "metal.plate.torso",
            "roadsign.kilt",
            "hoodie",
            "pants",
            "roadsign.gloves",
            "shoes.boots",
          ],
          [
            { item: "rifle.ak", max: 1 },
            { item: "ammo.rifle", max: 256 },
            ...MEDS_BELT,
          ],
        ),
        kit(
          "kit-t2",
          "Kit T2",
          "smg.thompson",
          "Esteira -> armário. Kit tier 2 (horas 12-48): coffee can, roadsign, moletom, bota, Thompson e 256 balas de pistola.",
          [
            "coffeecan.helmet",
            "roadsign.jacket",
            "roadsign.kilt",
            "hoodie",
            "pants",
            "roadsign.gloves",
            "shoes.boots",
          ],
          [
            { item: "smg.thompson", max: 1 },
            { item: "ammo.pistol", max: 256 },
            ...MEDS_BELT,
          ],
        ),
        kit(
          "kit-t1",
          "Kit T1",
          "pistol.revolver",
          "Esteira -> armário. Kit tier 1 (horas 4-12): capacete riot, madeira no corpo, camiseta, calça, revólver e balas.",
          [
            "riot.helmet",
            "wood.armor.jacket",
            "wood.armor.pants",
            "tshirt.long",
            "pants",
            "woodarmor.gloves",
            "burlap.shoes",
          ],
          [
            { item: "pistol.revolver", max: 1 },
            { item: "ammo.pistol", max: 128 },
            { item: "bandage", max: 6 },
          ],
        ),
        kit(
          "kit-primitivo",
          "Kit inicial",
          "bow.hunting",
          "Esteira -> armário. Kit das primeiras 4 horas (só primitivo): armadura de madeira, pano, arco e flechas.",
          [
            "wood.armor.helmet",
            "wood.armor.jacket",
            "wood.armor.pants",
            "burlap.shirt",
            "burlap.trousers",
            "woodarmor.gloves",
            "burlap.shoes",
          ],
          [
            { item: "bow.hunting", max: 1 },
            { item: "arrow.wooden", max: 64 },
            { item: "spear.wooden", max: 1 },
            { item: "bandage", max: 6 },
          ],
        ),
        kit(
          "kit-farm",
          "Kit farm",
          "jackhammer",
          "Esteira -> armário dos farmers (hazmat é T2): hazmat, picareta, machado, chá de minério e de madeira.",
          ["hazmatsuit"],
          [
            { item: "pickaxe", max: 1 },
            { item: "hatchet", max: 1 },
            { item: "oretea", max: 3 },
            { item: "woodtea", max: 3 },
            { item: "bandage", max: 3 },
          ],
        ),
      ],
    },
    {
      name: null,
      filters: [
        filter({
          slug: "mover-tudo",
          name: "Mover tudo",
          image: "box.wooden.large",
          description:
            "Leva tudo de um baú pro outro (todas as categorias). Pra esvaziar o drop box dos farmers na doca. Nunca use numa estação de triagem.",
          entries: [
            { category: "Weapons" },
            { category: "Construction" },
            { category: "Items" },
            { category: "Resources" },
            { category: "Clothing" },
            { category: "Tools" },
            { category: "Medical" },
            { category: "Food" },
            { category: "Ammo" },
            { category: "Traps" },
            { category: "Other" },
            { category: "Components" },
            { category: "Electrical" },
            { category: "Fun" },
          ],
        }),
      ],
    },
  ],
};
