import type {
  DreamHomeFloorMaterial,
  DreamHomePlacedItem,
  DreamHomeRoom,
  DreamHomeRoomType,
  DreamHomeStyleId,
  DreamHomeWallpaper,
} from '@/types/database';

export interface HomeStylePreset {
  id: DreamHomeStyleId;
  tagline: string;
  description: string;
  wallColor: string;
  wallpaper: DreamHomeWallpaper;
  floorMaterial: DreamHomeFloorMaterial;
  floorColor: string;
  primaryAccent: string;
  secondaryAccent: string;
  swatches: string[];
}

export const DREAM_HOME_STYLES: HomeStylePreset[] = [
  {
    id: 'Classic European',
    tagline: 'Panelling, herringbone oak & antique burgundy',
    description:
      'Refined wainscoting walls, warm French parquet floors, brass lighting and velvety accents.',
    wallColor: '#F3ECE2',
    wallpaper: 'wainscoting',
    floorMaterial: 'walnut-parquet',
    floorColor: '#9C7352',
    primaryAccent: '#6E1F2A',
    secondaryAccent: '#B78C56',
    swatches: ['#6E1F2A', '#8F4D44', '#B78C56', '#5E3A28'],
  },
  {
    id: 'Modern Minimalist',
    tagline: 'Architectural limestone & clean ivory geometry',
    description:
      'Gallery-like plaster walls, pale travertine stone floors and sculptural low-profile seating.',
    wallColor: '#F5F2EC',
    wallpaper: 'smooth',
    floorMaterial: 'travertine-stone',
    floorColor: '#DED6C8',
    primaryAccent: '#463C36',
    secondaryAccent: '#8D7E71',
    swatches: ['#463C36', '#76685C', '#9E9082', '#332A24'],
  },
  {
    id: 'Scandinavian',
    tagline: 'Airy linen plaster, pale oak & soft sage',
    description:
      'Sunlit cream walls, natural blonde timber planks and tactile bouclé textures.',
    wallColor: '#FAF7F0',
    wallpaper: 'linen',
    floorMaterial: 'warm-oak',
    floorColor: '#CFAF86',
    primaryAccent: '#6B5848',
    secondaryAccent: '#7C856B',
    swatches: ['#C49B7A', '#7C856B', '#9D8371', '#5D4838'],
  },
  {
    id: 'Luxury Contemporary',
    tagline: 'Fluted walnut, smoked marble & champagne brass',
    description:
      'Tailored ribbed timber walls, moody slate-marble floors and rich espresso & wine upholstery.',
    wallColor: '#EAE1D6',
    wallpaper: 'fluted-wood',
    floorMaterial: 'charcoal-slate',
    floorColor: '#564D4A',
    primaryAccent: '#5C1B24',
    secondaryAccent: '#C49A5E',
    swatches: ['#5C1B24', '#3F2C26', '#C49A5E', '#7A5448'],
  },
  {
    id: 'Cozy Cottage',
    tagline: 'Botanical toile, terracotta hearth & warm rose',
    description:
      'Storybook floral wall prints, sun-baked terracotta tiles and welcoming heritage wood furniture.',
    wallColor: '#F4EAE0',
    wallpaper: 'botanical',
    floorMaterial: 'terracotta-tile',
    floorColor: '#B8745B',
    primaryAccent: '#8F4128',
    secondaryAccent: '#9A555C',
    swatches: ['#8F4128', '#9A555C', '#74805C', '#6B4331'],
  },
  {
    id: 'Japandi',
    tagline: 'Wabi-sabi clay plaster, slatted wood & serenity',
    description:
      'Restful earth-toned plaster, fluted cedar accents, warm oak floorboards and organic foliage.',
    wallColor: '#EFE7DA',
    wallpaper: 'fluted-wood',
    floorMaterial: 'warm-oak',
    floorColor: '#BC996F',
    primaryAccent: '#5E4232',
    secondaryAccent: '#6C735B',
    swatches: ['#5E4232', '#6C735B', '#9E7B5D', '#3E2D24'],
  },
];

export const WALL_COLOR_SWATCHES = [
  { name: 'Warm Ivory', hex: '#FAF7F0' },
  { name: 'Mushroom Beige', hex: '#E8DFD3' },
  { name: 'Rose Parchment', hex: '#EFE0DE' },
  { name: 'Clay Terracotta', hex: '#DFC1B4' },
  { name: 'Muted Olive Wash', hex: '#DDE0D3' },
  { name: 'Dusky Mauve', hex: '#DFCFD6' },
  { name: 'Deep Burgundy', hex: '#541822' },
  { name: 'Espresso Timber', hex: '#3D2720' },
];

export const WALLPAPER_OPTIONS: Array<{
  id: DreamHomeWallpaper;
  label: string;
}> = [
  { id: 'smooth', label: 'Limewash Plaster' },
  { id: 'linen', label: 'Woven Linen' },
  { id: 'wainscoting', label: 'European Panelling' },
  { id: 'fluted-wood', label: 'Fluted Timber' },
  { id: 'botanical', label: 'Botanical Print' },
  { id: 'herringbone', label: 'Herringbone Tile' },
];

export const FLOOR_MATERIAL_OPTIONS: Array<{
  id: DreamHomeFloorMaterial;
  label: string;
  defaultColor: string;
}> = [
  { id: 'warm-oak', label: 'Warm Oak Plank', defaultColor: '#CFAF86' },
  { id: 'walnut-parquet', label: 'Walnut Herringbone', defaultColor: '#8B6242' },
  { id: 'travertine-stone', label: 'Limestone / Travertine', defaultColor: '#DFD6C7' },
  { id: 'terracotta-tile', label: 'Terracotta Pavers', defaultColor: '#B8745B' },
  { id: 'charcoal-slate', label: 'Smoked Slate Stone', defaultColor: '#564D4A' },
  { id: 'boucle-carpet', label: 'Linen Wool Carpet', defaultColor: '#DDD2C2' },
  { id: 'garden-lawn', label: 'Courtyard Lawn & Stone', defaultColor: '#7B8A66' },
];

export type FurnitureCategory =
  | 'Seating'
  | 'Bedroom & Storage'
  | 'Tables & Dining'
  | 'Kitchen & Bath'
  | 'Lighting & Rugs'
  | 'Plants & Decor';

export interface FurnitureCatalogItem {
  catalogId: string;
  label: string;
  category: FurnitureCategory;
  defaultWidth: number;
  defaultHeight: number;
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
  defaultColor: string;
  colorSwatches: string[];
  recommendedRooms: DreamHomeRoomType[];
}

export const FURNITURE_CATALOG: FurnitureCatalogItem[] = [
  {
    catalogId: 'sectional-sofa',
    label: 'L-Shape Lounge Sofa',
    category: 'Seating',
    defaultWidth: 170,
    defaultHeight: 112,
    minWidth: 110,
    maxWidth: 260,
    minHeight: 80,
    maxHeight: 190,
    defaultColor: '#7A2D3B',
    colorSwatches: ['#7A2D3B', '#A38B78', '#5B624C', '#4E362D', '#C9B3A6'],
    recommendedRooms: ['Living Room', 'Garden'],
  },
  {
    catalogId: 'velvet-sofa',
    label: 'Three-Seat Sofa',
    category: 'Seating',
    defaultWidth: 156,
    defaultHeight: 68,
    minWidth: 100,
    maxWidth: 240,
    minHeight: 50,
    maxHeight: 110,
    defaultColor: '#8C4D56',
    colorSwatches: ['#8C4D56', '#72232F', '#B7A290', '#636B55', '#52342A'],
    recommendedRooms: ['Living Room', 'Bedroom'],
  },
  {
    catalogId: 'accent-armchair',
    label: 'Lounge Armchair',
    category: 'Seating',
    defaultWidth: 64,
    defaultHeight: 64,
    minWidth: 44,
    maxWidth: 110,
    minHeight: 44,
    maxHeight: 110,
    defaultColor: '#A66D57',
    colorSwatches: ['#A66D57', '#7A2D3B', '#C9B6A2', '#646C55', '#4D3229'],
    recommendedRooms: ['Living Room', 'Bedroom', 'Garden'],
  },
  {
    catalogId: 'dining-chair',
    label: 'Upholstered Chair',
    category: 'Seating',
    defaultWidth: 42,
    defaultHeight: 42,
    minWidth: 30,
    maxWidth: 70,
    minHeight: 30,
    maxHeight: 70,
    defaultColor: '#8F6B51',
    colorSwatches: ['#8F6B51', '#6E1F2A', '#BFA895', '#5C4434'],
    recommendedRooms: ['Dining Room', 'Kitchen', 'Bedroom'],
  },
  {
    catalogId: 'king-bed',
    label: 'Canopy King Bed',
    category: 'Bedroom & Storage',
    defaultWidth: 154,
    defaultHeight: 170,
    minWidth: 110,
    maxWidth: 220,
    minHeight: 120,
    maxHeight: 230,
    defaultColor: '#C9B8A6',
    colorSwatches: ['#C9B8A6', '#8D4952', '#EFE6DC', '#766152', '#6D7660'],
    recommendedRooms: ['Bedroom'],
  },
  {
    catalogId: 'wardrobe',
    label: 'Timber Wardrobe',
    category: 'Bedroom & Storage',
    defaultWidth: 132,
    defaultHeight: 52,
    minWidth: 70,
    maxWidth: 220,
    minHeight: 36,
    maxHeight: 85,
    defaultColor: '#694632',
    colorSwatches: ['#694632', '#A68362', '#DFD3C3', '#422B20'],
    recommendedRooms: ['Bedroom'],
  },
  {
    catalogId: 'nightstand',
    label: 'Bedside Table',
    category: 'Bedroom & Storage',
    defaultWidth: 46,
    defaultHeight: 44,
    minWidth: 30,
    maxWidth: 80,
    minHeight: 30,
    maxHeight: 80,
    defaultColor: '#7D553C',
    colorSwatches: ['#7D553C', '#B4916E', '#E3D7C8', '#4E3125'],
    recommendedRooms: ['Bedroom', 'Living Room'],
  },
  {
    catalogId: 'coffee-table',
    label: 'Travertine Coffee Table',
    category: 'Tables & Dining',
    defaultWidth: 102,
    defaultHeight: 58,
    minWidth: 55,
    maxWidth: 170,
    minHeight: 40,
    maxHeight: 110,
    defaultColor: '#D6C8B6',
    colorSwatches: ['#D6C8B6', '#7A5138', '#4F362B', '#A88263'],
    recommendedRooms: ['Living Room'],
  },
  {
    catalogId: 'dining-table',
    label: 'Walnut Dining Table',
    category: 'Tables & Dining',
    defaultWidth: 164,
    defaultHeight: 92,
    minWidth: 96,
    maxWidth: 250,
    minHeight: 64,
    maxHeight: 150,
    defaultColor: '#6E4730',
    colorSwatches: ['#6E4730', '#A47D5C', '#D8CBB8', '#4A2E20'],
    recommendedRooms: ['Dining Room', 'Kitchen', 'Garden'],
  },
  {
    catalogId: 'kitchen-counter',
    label: 'Kitchen Prep & Stove',
    category: 'Kitchen & Bath',
    defaultWidth: 196,
    defaultHeight: 58,
    minWidth: 100,
    maxWidth: 320,
    minHeight: 44,
    maxHeight: 85,
    defaultColor: '#8B7968',
    colorSwatches: ['#8B7968', '#5E3A28', '#6B242E', '#DFD7CB', '#5C664F'],
    recommendedRooms: ['Kitchen'],
  },
  {
    catalogId: 'kitchen-island',
    label: 'Marble Kitchen Island',
    category: 'Kitchen & Bath',
    defaultWidth: 150,
    defaultHeight: 68,
    minWidth: 90,
    maxWidth: 240,
    minHeight: 50,
    maxHeight: 110,
    defaultColor: '#EFE8DD',
    colorSwatches: ['#EFE8DD', '#6B242E', '#5E3A28', '#787E6B'],
    recommendedRooms: ['Kitchen'],
  },
  {
    catalogId: 'refrigerator',
    label: 'Built-In Fridge',
    category: 'Kitchen & Bath',
    defaultWidth: 66,
    defaultHeight: 62,
    minWidth: 46,
    maxWidth: 100,
    minHeight: 46,
    maxHeight: 90,
    defaultColor: '#CEC5B9',
    colorSwatches: ['#CEC5B9', '#5A4A42', '#702833', '#EAE4DA'],
    recommendedRooms: ['Kitchen'],
  },
  {
    catalogId: 'soaking-tub',
    label: 'Freestanding Soaking Tub',
    category: 'Kitchen & Bath',
    defaultWidth: 136,
    defaultHeight: 70,
    minWidth: 90,
    maxWidth: 190,
    minHeight: 52,
    maxHeight: 110,
    defaultColor: '#F5EFE6',
    colorSwatches: ['#F5EFE6', '#D6C7B5', '#765C52', '#64232C'],
    recommendedRooms: ['Bathroom'],
  },
  {
    catalogId: 'bath-vanity',
    label: 'Double Stone Vanity',
    category: 'Kitchen & Bath',
    defaultWidth: 130,
    defaultHeight: 50,
    minWidth: 70,
    maxWidth: 210,
    minHeight: 38,
    maxHeight: 80,
    defaultColor: '#76523C',
    colorSwatches: ['#76523C', '#E3DACD', '#5F6652', '#5C1E26'],
    recommendedRooms: ['Bathroom'],
  },
  {
    catalogId: 'area-rug',
    label: 'Woven Area Rug',
    category: 'Lighting & Rugs',
    defaultWidth: 205,
    defaultHeight: 135,
    minWidth: 90,
    maxWidth: 340,
    minHeight: 70,
    maxHeight: 240,
    defaultColor: '#B5897E',
    colorSwatches: ['#B5897E', '#DFD3C3', '#7A2D3B', '#888B73', '#9E7B5D'],
    recommendedRooms: ['Living Room', 'Bedroom', 'Dining Room'],
  },
  {
    catalogId: 'chandelier-lamp',
    label: 'Warm Brass Lamp / Pendant',
    category: 'Lighting & Rugs',
    defaultWidth: 50,
    defaultHeight: 50,
    minWidth: 34,
    maxWidth: 96,
    minHeight: 34,
    maxHeight: 96,
    defaultColor: '#C99B58',
    colorSwatches: ['#C99B58', '#DFBA88', '#6B4837', '#F2E7D8'],
    recommendedRooms: ['Living Room', 'Dining Room', 'Bedroom', 'Kitchen'],
  },
  {
    catalogId: 'draped-curtain',
    label: 'Linen Arch Curtains',
    category: 'Lighting & Rugs',
    defaultWidth: 130,
    defaultHeight: 24,
    minWidth: 70,
    maxWidth: 260,
    minHeight: 16,
    maxHeight: 40,
    defaultColor: '#E5DBD0',
    colorSwatches: ['#E5DBD0', '#C69D99', '#8E3D4B', '#B8AB98'],
    recommendedRooms: ['Living Room', 'Bedroom', 'Dining Room'],
  },
  {
    catalogId: 'olive-plant',
    label: 'Indoor Olive / Fiddle Plant',
    category: 'Plants & Decor',
    defaultWidth: 48,
    defaultHeight: 48,
    minWidth: 28,
    maxWidth: 96,
    minHeight: 28,
    maxHeight: 96,
    defaultColor: '#697A54',
    colorSwatches: ['#697A54', '#506445', '#828C66', '#9D5D49'],
    recommendedRooms: ['Living Room', 'Garden', 'Bedroom', 'Dining Room'],
  },
  {
    catalogId: 'wall-painting',
    label: 'Framed Canvas Artwork',
    category: 'Plants & Decor',
    defaultWidth: 92,
    defaultHeight: 22,
    minWidth: 48,
    maxWidth: 180,
    minHeight: 16,
    maxHeight: 36,
    defaultColor: '#9E5D52',
    colorSwatches: ['#9E5D52', '#6E1F2A', '#B78C56', '#5F6954', '#5E3A28'],
    recommendedRooms: ['Living Room', 'Bedroom', 'Dining Room'],
  },
  {
    catalogId: 'fireplace',
    label: 'Carved Mantel Fireplace',
    category: 'Plants & Decor',
    defaultWidth: 124,
    defaultHeight: 42,
    minWidth: 80,
    maxWidth: 200,
    minHeight: 30,
    maxHeight: 70,
    defaultColor: '#DFD5C8',
    colorSwatches: ['#DFD5C8', '#786258', '#6B242E', '#4F3A32'],
    recommendedRooms: ['Living Room', 'Bedroom'],
  },
  {
    catalogId: 'patio-daybed',
    label: 'Terrace Garden Pergola Set',
    category: 'Plants & Decor',
    defaultWidth: 160,
    defaultHeight: 112,
    minWidth: 95,
    maxWidth: 240,
    minHeight: 75,
    maxHeight: 180,
    defaultColor: '#A98A71',
    colorSwatches: ['#A98A71', '#DFD3C3', '#7A2D3B', '#6A7757'],
    recommendedRooms: ['Garden'],
  },
];

export const ROOM_TYPES: DreamHomeRoomType[] = [
  'Living Room',
  'Bedroom',
  'Kitchen',
  'Bathroom',
  'Dining Room',
  'Garden',
];

export const ROOM_CANVAS_WIDTH = 640;
export const ROOM_CANVAS_HEIGHT = 440;

export function getFurnitureSpec(catalogId: string): FurnitureCatalogItem | undefined {
  return FURNITURE_CATALOG.find((item) => item.catalogId === catalogId);
}

export function getStylePreset(styleId: DreamHomeStyleId): HomeStylePreset {
  return (
    DREAM_HOME_STYLES.find((s) => s.id === styleId) ?? DREAM_HOME_STYLES[0]
  );
}

export function makePlacedItem(
  catalogId: string,
  overrides: Partial<DreamHomePlacedItem> = {}
): DreamHomePlacedItem {
  const spec = getFurnitureSpec(catalogId) ?? FURNITURE_CATALOG[0];
  return {
    id:
      overrides.id ??
      `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    catalogId: spec.catalogId,
    label: overrides.label ?? spec.label,
    category: overrides.category ?? spec.category,
    width: overrides.width ?? spec.defaultWidth,
    height: overrides.height ?? spec.defaultHeight,
    x:
      overrides.x ??
      Math.round((ROOM_CANVAS_WIDTH - (overrides.width ?? spec.defaultWidth)) / 2),
    y:
      overrides.y ??
      Math.round((ROOM_CANVAS_HEIGHT - (overrides.height ?? spec.defaultHeight)) / 2),
    rotation: overrides.rotation ?? 0,
    color: overrides.color ?? spec.defaultColor,
    zIndex: overrides.zIndex ?? (spec.catalogId === 'area-rug' ? 1 : 5),
  };
}

export interface HouseTemplateDefinition {
  key: string;
  name: string;
  subtitle: string;
  style: DreamHomeStyleId;
  buildRooms: () => DreamHomeRoom[];
}

function buildParisApartmentRooms(): DreamHomeRoom[] {
  return [
    {
      id: 'room-living',
      name: 'Candlelit Salon',
      type: 'Living Room',
      width: 640,
      height: 440,
      wallColor: '#F3ECE2',
      wallpaper: 'wainscoting',
      floorMaterial: 'walnut-parquet',
      floorColor: '#9C7352',
      lightingMood: 'golden-hour',
      floorX: 0,
      floorY: 0,
      items: [
        makePlacedItem('draped-curtain', { id: 'p-curt', x: 255, y: 10 }),
        makePlacedItem('fireplace', { id: 'p-fire', x: 258, y: 382 }),
        makePlacedItem('area-rug', { id: 'p-rug', x: 215, y: 150, color: '#B5897E' }),
        makePlacedItem('sectional-sofa', { id: 'p-sofa', x: 235, y: 92, color: '#6E1F2A' }),
        makePlacedItem('coffee-table', { id: 'p-ct', x: 268, y: 226, color: '#DED4C6' }),
        makePlacedItem('accent-armchair', { id: 'p-ch', x: 438, y: 185, rotation: 315, color: '#A66D57' }),
        makePlacedItem('chandelier-lamp', { id: 'p-lamp', x: 162, y: 112 }),
        makePlacedItem('olive-plant', { id: 'p-pl', x: 540, y: 42 }),
      ],
    },
    {
      id: 'room-bedroom',
      name: 'Primary Suite',
      type: 'Bedroom',
      width: 640,
      height: 440,
      wallColor: '#EFE0DE',
      wallpaper: 'linen',
      floorMaterial: 'warm-oak',
      floorColor: '#CFAF86',
      lightingMood: 'golden-hour',
      floorX: 1,
      floorY: 0,
      items: [
        makePlacedItem('area-rug', { id: 'b-rug', x: 218, y: 138, color: '#DFD3C3' }),
        makePlacedItem('king-bed', { id: 'b-bed', x: 242, y: 36, color: '#8D4952' }),
        makePlacedItem('nightstand', { id: 'b-ns1', x: 180, y: 42 }),
        makePlacedItem('nightstand', { id: 'b-ns2', x: 410, y: 42 }),
        makePlacedItem('wardrobe', { id: 'b-wr', x: 46, y: 356 }),
        makePlacedItem('accent-armchair', { id: 'b-ch', x: 492, y: 300, rotation: 215 }),
        makePlacedItem('olive-plant', { id: 'b-pl', x: 536, y: 46 }),
      ],
    },
    {
      id: 'room-kitchen',
      name: 'Artisan Kitchen',
      type: 'Kitchen',
      width: 640,
      height: 440,
      wallColor: '#FAF7F0',
      wallpaper: 'herringbone',
      floorMaterial: 'travertine-stone',
      floorColor: '#DED6C8',
      lightingMood: 'daylight',
      floorX: 0,
      floorY: 1,
      items: [
        makePlacedItem('kitchen-counter', { id: 'k-cnt', x: 148, y: 24, color: '#5E3A28' }),
        makePlacedItem('refrigerator', { id: 'k-fr', x: 64, y: 24 }),
        makePlacedItem('kitchen-island', { id: 'k-is', x: 242, y: 194, color: '#6B242E' }),
        makePlacedItem('dining-chair', { id: 'k-c1', x: 256, y: 274 }),
        makePlacedItem('dining-chair', { id: 'k-c2', x: 334, y: 274 }),
        makePlacedItem('olive-plant', { id: 'k-pl', x: 520, y: 342 }),
      ],
    },
    {
      id: 'room-dining',
      name: 'Supper Room',
      type: 'Dining Room',
      width: 640,
      height: 440,
      wallColor: '#E8DFD3',
      wallpaper: 'wainscoting',
      floorMaterial: 'walnut-parquet',
      floorColor: '#8B6242',
      lightingMood: 'candlelit',
      floorX: 1,
      floorY: 1,
      items: [
        makePlacedItem('area-rug', { id: 'd-rug', x: 205, y: 145, width: 230, height: 150, color: '#C9B5A3' }),
        makePlacedItem('dining-table', { id: 'd-tbl', x: 238, y: 174 }),
        makePlacedItem('dining-chair', { id: 'd-c1', x: 256, y: 124 }),
        makePlacedItem('dining-chair', { id: 'd-c2', x: 340, y: 124 }),
        makePlacedItem('dining-chair', { id: 'd-c3', x: 256, y: 276, rotation: 180 }),
        makePlacedItem('dining-chair', { id: 'd-c4', x: 340, y: 276, rotation: 180 }),
        makePlacedItem('chandelier-lamp', { id: 'd-ch', x: 295, y: 196 }),
        makePlacedItem('wall-painting', { id: 'd-art', x: 274, y: 14 }),
      ],
    },
    {
      id: 'room-bathroom',
      name: 'Travertine Bath',
      type: 'Bathroom',
      width: 640,
      height: 440,
      wallColor: '#E8DFD3',
      wallpaper: 'herringbone',
      floorMaterial: 'travertine-stone',
      floorColor: '#DFD6C7',
      lightingMood: 'daylight',
      floorX: 2,
      floorY: 0,
      items: [
        makePlacedItem('soaking-tub', { id: 'bt-tub', x: 74, y: 54 }),
        makePlacedItem('bath-vanity', { id: 'bt-van', x: 430, y: 38 }),
        makePlacedItem('area-rug', { id: 'bt-rug', x: 224, y: 210, width: 170, height: 96, color: '#DFD3C3' }),
        makePlacedItem('olive-plant', { id: 'bt-pl', x: 522, y: 332 }),
      ],
    },
    {
      id: 'room-garden',
      name: 'Courtyard Terrace',
      type: 'Garden',
      width: 640,
      height: 440,
      wallColor: '#DDE0D3',
      wallpaper: 'botanical',
      floorMaterial: 'garden-lawn',
      floorColor: '#7B8A66',
      lightingMood: 'golden-hour',
      floorX: 2,
      floorY: 1,
      items: [
        makePlacedItem('patio-daybed', { id: 'g-patio', x: 224, y: 144 }),
        makePlacedItem('olive-plant', { id: 'g-p1', x: 54, y: 42, width: 64, height: 64 }),
        makePlacedItem('olive-plant', { id: 'g-p2', x: 522, y: 48, width: 68, height: 68 }),
        makePlacedItem('olive-plant', { id: 'g-p3', x: 72, y: 326, width: 60, height: 60 }),
        makePlacedItem('chandelier-lamp', { id: 'g-l1', x: 496, y: 316 }),
      ],
    },
  ];
}

function buildCozySanctuaryRooms(): DreamHomeRoom[] {
  return buildParisApartmentRooms().map((room) => ({
    ...room,
    wallColor: room.type === 'Garden' ? '#DDE0D3' : '#F4EAE0',
    wallpaper:
      room.type === 'Living Room' || room.type === 'Bedroom'
        ? 'botanical'
        : room.wallpaper,
    floorMaterial:
      room.type === 'Kitchen' || room.type === 'Dining Room'
        ? 'terracotta-tile'
        : room.floorMaterial,
    floorColor:
      room.type === 'Kitchen' || room.type === 'Dining Room'
        ? '#B8745B'
        : room.floorColor,
  }));
}

function buildEmptyCanvasRooms(): DreamHomeRoom[] {
  return [
    {
      id: 'room-living',
      name: 'Main Living Room',
      type: 'Living Room',
      width: 640,
      height: 440,
      wallColor: '#FAF7F0',
      wallpaper: 'smooth',
      floorMaterial: 'warm-oak',
      floorColor: '#CFAF86',
      lightingMood: 'daylight',
      floorX: 0,
      floorY: 0,
      items: [],
    },
  ];
}

export const HOUSE_TEMPLATES: HouseTemplateDefinition[] = [
  {
    key: 'paris-apartment',
    name: 'Parisian Velvet Residence',
    subtitle: '6 rooms furnished in Classic European oak, burgundy & antique brass',
    style: 'Classic European',
    buildRooms: buildParisApartmentRooms,
  },
  {
    key: 'cozy-cottage',
    name: 'Sunlit Terracotta Sanctuary',
    subtitle: '6 warm cottage rooms with botanical prints & hearth details',
    style: 'Cozy Cottage',
    buildRooms: buildCozySanctuaryRooms,
  },
  {
    key: 'empty',
    name: 'Blank Architectural Canvas',
    subtitle: 'Start from an empty room and build every wall, floor & piece together',
    style: 'Modern Minimalist',
    buildRooms: buildEmptyCanvasRooms,
  },
];

export function buildTemplateRooms(templateKey: string): DreamHomeRoom[] {
  const found =
    HOUSE_TEMPLATES.find((t) => t.key === templateKey) ?? HOUSE_TEMPLATES[0];
  return found.buildRooms();
}

export function clampPlacedItemToRoom(item: DreamHomePlacedItem): DreamHomePlacedItem {
  const spec = getFurnitureSpec(item.catalogId);
  const width = Math.max(
    spec?.minWidth ?? 24,
    Math.min(spec?.maxWidth ?? 360, Math.round(item.width))
  );
  const height = Math.max(
    spec?.minHeight ?? 20,
    Math.min(spec?.maxHeight ?? 300, Math.round(item.height))
  );
  const x = Math.max(4, Math.min(ROOM_CANVAS_WIDTH - width - 4, Math.round(item.x)));
  const y = Math.max(4, Math.min(ROOM_CANVAS_HEIGHT - height - 4, Math.round(item.y)));
  const rotation = ((Math.round(item.rotation) % 360) + 360) % 360;
  return { ...item, width, height, x, y, rotation };
}

export function applyStylePresetToRooms(
  rooms: DreamHomeRoom[],
  styleId: DreamHomeStyleId
): DreamHomeRoom[] {
  const preset = getStylePreset(styleId);
  return rooms.map((room) => ({
    ...room,
    wallColor: room.type === 'Garden' ? '#DDE0D3' : preset.wallColor,
    wallpaper: room.type === 'Garden' ? 'botanical' : preset.wallpaper,
    floorMaterial: room.type === 'Garden' ? 'garden-lawn' : preset.floorMaterial,
    floorColor: room.type === 'Garden' ? '#7B8A66' : preset.floorColor,
    items: room.items.map((it) => {
      if (it.catalogId === 'sectional-sofa' || it.catalogId === 'velvet-sofa') {
        return { ...it, color: preset.primaryAccent };
      }
      if (it.catalogId === 'accent-armchair' || it.catalogId === 'area-rug') {
        return { ...it, color: preset.secondaryAccent };
      }
      return it;
    }),
  }));
}
