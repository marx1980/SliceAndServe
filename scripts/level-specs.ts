import type { OrderDefinition, ToolId } from '../src/game/model/types';

/** Authoring skeleton for a campaign level; the tuner picks the seed and fine-tunes the knobs. */
export interface LevelSpec {
  id: string;
  title: string;
  /** Board shape, 12 to 16 cells. */
  mask: readonly string[];
  /** Number of flavours, taken from the start of the flavour list. */
  flavors: number;
  orders: OrderDefinition[];
  tools: ToolId[];
  /** Win rate of the ordinary agent to aim for. */
  target: number;
}

const S = 'strawberry';
const C = 'chocolate';
const Lm = 'lemon';
const P = 'pistachio';
const B = 'blueberry';

const any = (count: number): OrderDefinition => ({ kind: 'complete-any', count });
const flavor = (f: string, count: number): OrderDefinition => ({
  kind: 'complete-flavor',
  flavor: f,
  count,
});
const distinct = (count: number): OrderDefinition => ({ kind: 'complete-distinct', count });
const SRV: ToolId[] = ['server'];
const SM: ToolId[] = ['server', 'mitt'];
const SMS: ToolId[] = ['server', 'mitt', 'spoon'];
const ALL: ToolId[] = ['server', 'mitt', 'spoon', 'bin'];

const SHEET = ['####', '####', '####'];
const PLUS = ['.##.', '####', '####', '.##.'];
const DIAMOND = ['..#..', '.###.', '#####', '.###.', '..#..'];
const FLOWER = ['.###.', '##.##', '#####', '.#.#.'];
const HOURGLASS = ['####', '.##.', '.##.', '.##.', '####'];
const FRAME = ['####', '#..#', '#..#', '#..#', '####'];
const WINDOWS = ['#####', '#.#.#', '#####'];
const HEART = ['##.##', '#####', '.###.', '..#..'];
const TABLE = ['#####', '#####', '.##..', '.##..'];
const SOFA = ['##.##', '##.##', '#####', '..#..'];
const SLANT = ['.###', '####', '####', '###.'];
const CLOUD = ['.###.', '#####', '.####', '..##.'];
const CORNER = ['.###', '####', '####', '####'];
const COUNTER = ['#####', '#####', '#####'];
const SQUARE = ['####', '####', '####', '####'];
const HALL = ['.###.', '#####', '#####', '.###.'];

/** L04 to L30. Chapter 1 ends at L15 (customer event), chapter 2 at L30 (town festival). */
export const SPECS: LevelSpec[] = [
  {
    id: 'L04',
    title: 'Birthday Party',
    mask: SHEET,
    flavors: 4,
    orders: [any(6)],
    tools: [],
    target: 0.93,
  },
  {
    id: 'L05',
    title: 'Festival',
    mask: SLANT,
    flavors: 5,
    orders: [distinct(4)],
    tools: [],
    target: 0.93,
  },
  {
    id: 'L06',
    title: 'Double Batch',
    mask: HOURGLASS,
    flavors: 4,
    orders: [any(8)],
    tools: SRV,
    target: 0.92,
  },
  {
    id: 'L07',
    title: 'Rush Hour',
    mask: CORNER,
    flavors: 5,
    orders: [flavor(S, 2), flavor(C, 1), any(7)],
    tools: SRV,
    target: 0.91,
  },
  {
    id: 'L08',
    title: 'Plus Plate',
    mask: PLUS,
    flavors: 4,
    orders: [any(9)],
    tools: SRV,
    target: 0.92,
  },
  {
    id: 'L09',
    title: 'Rainbow Tray',
    mask: COUNTER,
    flavors: 5,
    orders: [distinct(4), any(8)],
    tools: SM,
    target: 0.9,
  },
  {
    id: 'L10',
    title: 'Sunday Special',
    mask: CLOUD,
    flavors: 5,
    orders: [distinct(4), any(8)],
    tools: SM,
    target: 0.89,
  },
  {
    id: 'L11',
    title: 'Lunch Crowd',
    mask: TABLE,
    flavors: 5,
    orders: [any(9)],
    tools: SM,
    target: 0.85,
  },
  {
    id: 'L12',
    title: 'Quiet Afternoon',
    mask: SQUARE,
    flavors: 5,
    orders: [any(8)],
    tools: SMS,
    target: 0.92,
  },
  {
    id: 'L13',
    title: 'Critic Calling',
    mask: HEART,
    flavors: 4,
    orders: [flavor(S, 2), flavor(Lm, 1), any(9)],
    tools: SMS,
    target: 0.83,
  },
  {
    id: 'L14',
    title: 'Sofia Tastes',
    mask: SHEET,
    flavors: 5,
    orders: [distinct(5)],
    tools: SMS,
    target: 0.82,
  },
  {
    id: 'L15',
    title: 'Grand Reopening',
    mask: HALL,
    flavors: 6,
    orders: [flavor(B, 1), any(9)],
    tools: ALL,
    target: 0.8,
  },
  {
    id: 'L16',
    title: 'Fresh Start',
    mask: DIAMOND,
    flavors: 4,
    orders: [any(10)],
    tools: ALL,
    target: 0.84,
  },
  {
    id: 'L17',
    title: 'Window Display',
    mask: FRAME,
    flavors: 4,
    orders: [any(7)],
    tools: ALL,
    target: 0.82,
  },
  {
    id: 'L18',
    title: 'Tea Garden',
    mask: FLOWER,
    flavors: 5,
    orders: [distinct(5)],
    tools: ALL,
    target: 0.81,
  },
  {
    id: 'L19',
    title: 'Chocolate Room',
    mask: SOFA,
    flavors: 4,
    orders: [flavor(C, 3), any(9)],
    tools: ALL,
    target: 0.8,
  },
  {
    id: 'L20',
    title: 'On a Roll',
    mask: SLANT,
    flavors: 5,
    orders: [any(12)],
    tools: ALL,
    target: 0.79,
  },
  {
    id: 'L21',
    title: 'Delivery Run',
    mask: HOURGLASS,
    flavors: 5,
    orders: [any(8)],
    tools: ALL,
    target: 0.78,
  },
  {
    id: 'L22',
    title: 'Wedding Planner',
    mask: COUNTER,
    flavors: 6,
    orders: [flavor(S, 1), flavor(P, 1), flavor(Lm, 1), any(8)],
    tools: ALL,
    target: 0.77,
  },
  {
    id: 'L23',
    title: 'Tight Squeeze',
    mask: PLUS,
    flavors: 5,
    orders: [any(7)],
    tools: ALL,
    target: 0.75,
  },
  {
    id: 'L24',
    title: 'Pastry Parade',
    mask: SQUARE,
    flavors: 6,
    orders: [distinct(6)],
    tools: ALL,
    target: 0.77,
  },
  {
    id: 'L25',
    title: 'Rival Baker',
    mask: CORNER,
    flavors: 5,
    orders: [flavor(S, 3), flavor(Lm, 2), any(10)],
    tools: ALL,
    target: 0.75,
  },
  {
    id: 'L26',
    title: 'Rooftop Cafe',
    mask: WINDOWS,
    flavors: 4,
    orders: [any(7)],
    tools: ALL,
    target: 0.74,
  },
  {
    id: 'L27',
    title: 'Slow Sunday',
    mask: HALL,
    flavors: 5,
    orders: [any(11)],
    tools: ALL,
    target: 0.92,
  },
  {
    id: 'L28',
    title: 'Critics Panel',
    // Five orders take three rows on a phone, so this board has four rows at most.
    mask: HEART,
    flavors: 5,
    orders: [flavor(S, 1), flavor(C, 1), flavor(Lm, 1), flavor(P, 1), flavor(B, 1)],
    tools: ALL,
    target: 0.74,
  },
  {
    id: 'L29',
    title: 'Last Order',
    mask: CLOUD,
    flavors: 5,
    orders: [distinct(5), any(12)],
    tools: ALL,
    target: 0.74,
  },
  {
    id: 'L30',
    title: 'Town Festival',
    mask: SQUARE,
    flavors: 6,
    orders: [distinct(6), any(10)],
    tools: ALL,
    target: 0.71,
  },
];
