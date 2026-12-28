const CUT = '\u0001';
const oneOf = (list) => '(?:' + list.map((p) => p.replace(/ /g, '\\s+')).join('|') + ')';
const words = (s) => s.split(/\s+/).filter(Boolean);
const capitalise = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const TITLES = ['Dr', 'Mr', 'Mrs', 'Ms', 'Prof', 'vs'];
const SHORT_FORMS = ['a\\.m', 'p\\.m', 'e\\.g', 'i\\.e', 'etc'];
const BEFORE_NEXT = ['the', 'my', 'our', 'your', 'his', 'her', 'their', 'is', 'do', 'comes', 'for'];
const AFTER_NEXT = ['week', 'weeks', 'month', 'year', 'day', 'days', 'time', 'semester', 'sem', 'term', 'step', 'one', 'to',
  'few', 'two', 'three', 'morning', 'evening', 'night', 'weekend', 'class', 'lecture', 'meeting', 'exam', 'monday',
  'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const CONNECTORS = ['new note', 'next note', 'and also', 'another thing', 'one more thing', 'apart from that',
  'other than that', 'by the way', 'oh and'];
const FILLERS = ['um', 'uh', 'er', 'so', 'okay', 'ok', 'also', 'and', 'then', 'yeah', 'actually', 'basically', 'plus'];
const COMMA_FILLERS = ['well', 'like', 'right', 'now'];
const NOT_BUY = ['\\d', 'the', 'then', 'this', 'that', 'now', 'next', 'end', 'noon', 'evening', 'morning', 'today',
  'tonight', 'tomorrow', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'myself',
  'mistake', 'bus', 'train', 'car', 'using'];

const RE_STOP = new RegExp(`(?<!\\b${oneOf(TITLES)})(?<!\\b${oneOf(SHORT_FORMS)}(?=\\.\\s+[^A-Z]))\\.(?=\\s|$)`, 'g');
const RE_NEXT = new RegExp(`(?<!\\b${oneOf(BEFORE_NEXT)}\\s+)\\bnext\\b(?!\\s+${oneOf(AFTER_NEXT)}\\b)`, 'gi');
const RE_CONNECTORS = new RegExp(`\\b${oneOf(CONNECTORS)}\\b`, 'gi');
const RE_FILLERS = new RegExp(`^(?:[,\\s]+|${oneOf(FILLERS)}(?=[\\s,]|$)|${oneOf(COMMA_FILLERS)}(?=,))+`, 'i');
const RE_BY = new RegExp(`^by(?=\\s+(?!${oneOf(NOT_BUY)}))`, 'i');

const tidy = (part) => capitalise(part.trim().replace(RE_FILLERS, '').replace(/[,\s.]+$/, '').replace(RE_BY, 'Buy'));

export function splitTranscript(text) {
  return String(text ?? '')
    .replace(RE_CONNECTORS, CUT)
    .replace(RE_NEXT, CUT)
    .replace(RE_STOP, CUT)
    .replace(/([?!])(?=\s|$)|\r?\n/g, '$1' + CUT)
    .split(CUT).map(tidy).filter(Boolean);
}

const JOINERS = ['and then', 'and', 'also', 'then', 'plus'];
const STARTERS = ['i need', 'i have to', 'i should', 'i want', 'i must', 'i will', "i'll", 'i also', 'we need',
  'we have to', 'we should', 'remind me', 'remember to', "don't forget", 'do not forget'];
const VERBS = ['call', 'ring', 'text', 'email', 'message', 'meet', 'visit', 'wish', 'ask', 'tell', 'buy', 'get', 'pick up',
  'order', 'pay', 'renew', 'book', 'clean', 'wash', 'go to', 'do the', 'finish', 'submit', 'complete', 'prepare',
  'write', 'run the', 'study for', 'revise'];
const BEFORE_VERB = ['to', 'the', 'a', 'an', 'my', 'our', 'your', 'his', 'her', 'their', 'this', 'that', 'i', 'we', 'you',
  'they', 'please', "don't", 'not', 'never', 'must', 'should', 'will', 'can', "i'll", 'need', 'phone', 'video', 'help'];
const NEW_THOUGHT = `(?<!\\b${oneOf(BEFORE_VERB)})\\s+(?=${oneOf(VERBS)}\\b)`;
const GOODS = ['milks?', 'eggs?', 'bread', 'butter', 'cheese', 'paneer', 'curd', 'yogh?urt', 'cream', 'ghee', 'oil', 'cooking oil',
  'rice', 'dal', 'lentils?', 'flour', 'atta', 'sugar', 'salt', 'spices', 'masala', 'tea', 'coffee', 'biscuits?', 'chips',
  'snacks', 'chocolates?', 'noodles', 'pasta', 'maggi', 'oats', 'cereal', 'honey', 'jam', 'ketchup', 'juice', 'water bottles?',
  'fruits?', 'vegetables', 'veggies', 'onions?', 'potato(?:es)?', 'tomato(?:es)?', 'garlic', 'ginger', 'chill?(?:i|ies)',
  'coriander', 'lemons?', 'apples?', 'bananas?', 'mango(?:es)?', 'oranges', 'grapes', 'chicken', 'mutton', 'fish', 'meat',
  'soap', 'shampoo', 'conditioner', 'toothpaste', 'toothbrush(?:es)?', 'detergent', 'washing powder', 'tissues?',
  'toilet paper', 'handwash', 'deodorant', 'face wash', 'batteries', 'bulbs?', 'pens?', 'pencils?', 'notebooks?',
  'printer paper', 'medicines?', 'groceries', 'shoes', 'socks', 'clothes', 'charger', 'phone charger', 'earphones'];
const MID_BY = `\\s+(?=by\\s+(?:(?:a|an|some|more|new|one|two|three|four|five|six|\\d+)\\s+)*(?:packets? of\\s+)?${oneOf(GOODS)}\\b)`;
const RE_JOIN = new RegExp(`\\s*,\\s*(?:${oneOf(JOINERS)}\\s+)?|\\s+${oneOf(JOINERS)}\\s+|\\s+(?=${oneOf(STARTERS)}\\b)|${NEW_THOUGHT}|${MID_BY}`, 'gi');
const RE_TAIL = new RegExp(`\\s+${oneOf(JOINERS)}$`, 'i');

const RE_LISTED = /^(?:a|an|the|some)\s/i;

export function softSplits(piece) {
  const cuts = [];
  for (const m of piece.matchAll(RE_JOIN)) {
    const sides = [tidy(piece.slice(0, m.index).replace(RE_TAIL, '')), tidy(piece.slice(m.index + m[0].length))];
    if (sides.every((s) => words(s).length > 1) && !RE_LISTED.test(sides[1])) cuts.push(sides);
  }
  return cuts.slice(0, 8);
}

const LEAD_INS = ['add to the shopping list', 'add to my shopping list', 'put on the shopping list', 'i need to buy',
  'i need to get', 'i have to buy', 'i want to buy', 'we need to buy', 'need to buy', 'need to get', 'we are out of',
  "we're out of", 'running low on', 'shopping list', 'pick up', 'purchase', 'i need', 'we need', 'need', 'order', 'buy',
  'get', 'add'];
const TRAILERS = ['to the shopping list', 'to my shopping list', 'on the shopping list', 'in the shopping list',
  'to the list', 'from the shop', 'from the store', 'from the market', 'on the way home', 'on the way back'];
const RE_LEAD = new RegExp(`^${oneOf(LEAD_INS)}\\b`, 'i');
const RE_TRAIL = new RegExp(`\\s*\\b${oneOf(TRAILERS)}\\s*$`, 'i');

export function toChecklistItems(text) {
  const items = text.trim().replace(RE_LEAD, '').replace(RE_TRAIL, '')
    .split(/,|\s+(?:and|plus|&)\s+/i)
    .map((s) => capitalise(s.trim().replace(/^(?:and|some|more|a|an|the)\s+/i, '').trim()))
    .filter(Boolean);
  return items.length ? items : [text];
}

const STOP = new Set(('i me my we our you your the a an to of in on at for with and or but is are was were be ' +
  'been am do does did have has had need needs want wants should must will would can could that this it its ' +
  'about from by as so then also just really remind remember get got going go im ive dont not no there some ' +
  'any please').split(' '));

export function proposeNodeName(text) {
  const keep = words(text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '')).filter((w) => !STOP.has(w)).slice(0, 2);
  return keep.map(capitalise).join(' ') || 'New Node';
}
