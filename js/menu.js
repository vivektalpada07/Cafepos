/* ================================================================
   MENU — MiHo (Coffee • Eatery • Experiences)

   To publish a new menu to ALL devices:
     1. edit the lists below
     2. raise MENU_VERSION by 1
     3. git push
   On next open, every device switches to this menu automatically.
   Photos the owner uploaded and "Sold out" switches are kept for
   items whose id stays the same.

   img:   leave "" to show the emoji, or the owner uploads a photo in Owner > Menu
   price: in rupees (before GST)
   desc:  small line shown under the name
================================================================ */
const MENU_VERSION = 3;   // v3 = final MiHo menu (30 Nov 2026)

const CATEGORIES = [
  { id: 'small',     name: 'Small Plates',      icon: '🍟' },
  { id: 'toast',     name: 'MiHo Slabs',        icon: '🥑' },
  { id: 'panini',    name: 'Paninis',           icon: '🥪' },
  { id: 'meals',     name: 'Healthy Meals',     icon: '🥗' },
  { id: 'addons',    name: 'Meal Add-ons',      icon: '➕' },
  { id: 'hot',       name: 'Hot Classics',      icon: '☕' },
  { id: 'choc',      name: 'Hot Chocolates',    icon: '🍫' },
  { id: 'cold',      name: 'Cold Icons',        icon: '🧊' },
  { id: 'matcha',    name: 'Matchas',           icon: '🍵' },
  { id: 'signature', name: 'MiHo Signatures',   icon: '✨' },
  { id: 'sweet',     name: 'Sweet Tooth',       icon: '🧇' },
];

// Healthy Signature Meals: every flavour comes as Wrap / Salad / Bowl.
// The pop-up asks for protein (and grain for bowls).
const MEAL_FLAVOURS = [
  { key: 'mex', name: 'Mexican Fiesta',  emoji: '🌮', desc: 'Guacamole, black beans, corn salsa · chipotle-lime / chimichurri' },
  { key: 'ita', name: 'Italian Garden',  emoji: '🫒', desc: 'Cannellini, broccoli, peppers, caponata · pesto / garlic toum' },
  { key: 'ind', name: 'Indian Harvest',  emoji: '🌶️', desc: 'Masala hummus, sweet potato, sprouts · tikka / mint chutney' },
  { key: 'per', name: 'Peri Peri Fire',  emoji: '🔥', desc: 'Tomato hummus, tzatziki, broccoli · peri-peri / garlic toum' },
];
const MEAL_BASES = [
  { key: 'wrap',  name: 'Wrap',  price: 349, note: 'Whole-wheat wrap' },
  { key: 'salad', name: 'Salad', price: 379, note: 'Fresh lettuce base' },
  { key: 'bowl',  name: 'Bowl',  price: 399, note: 'Pick grain + protein' },
];

const DEFAULT_MENU = [
  // ---------- SMALL PLATES ----------
  { id: 'sp1', cat: 'small', name: 'Peri Peri Fries',           price: 179, emoji: '🍟', desc: 'Peri-peri seasoning · signature dip' },
  { id: 'sp2', cat: 'small', name: 'Garlic Herb Bread',         price: 199, emoji: '🥖', desc: 'Garlic-cheese butter · fragrant herbs' },
  { id: 'sp3', cat: 'small', name: 'Crispy Potato Rösti',       price: 229, emoji: '🥔', desc: 'Golden rösti · signature dip' },
  { id: 'sp4', cat: 'small', name: 'MiHo Special Pesto Bread',  price: 289, emoji: '🌿', desc: 'Focaccia · pesto · mozzarella · jalapeño · parmesan' },
  { id: 'sp5', cat: 'small', name: 'Herb-Crusted Paneer Bites', price: 289, emoji: '🧀', desc: 'Paneer in herb crumb · signature dip' },

  // ---------- MIHO SLABS (open sandwiches) — price = one slab, price2 = two slabs ----------
  { id: 'ot1', cat: 'toast', name: 'The Daily',             price: 219, price2: 349, emoji: '🥑', desc: 'Avocado · butter · sesame' },
  { id: 'ot3', cat: 'toast', name: 'Ruby Hummus Toast',     price: 239, price2: 399, emoji: '🫜', desc: 'Beetroot hummus · chickpeas · feta · mint' },
  { id: 'ot2', cat: 'toast', name: 'Creamy Mushroom Toast', price: 239, price2: 399, emoji: '🍄', desc: 'Garlic mushrooms · cream cheese · herbs' },
  { id: 'ot4', cat: 'toast', name: 'Aussie Smashed Avo',    price: 249, price2: 429, emoji: '🥑', desc: 'Avocado · tomato · feta · pickled onion' },

  // ---------- PANINIS (focaccia, pressed & grilled) ----------
  { id: 'pn1', cat: 'panini', name: 'Mushroom Melt',        price: 339, emoji: '🍄', desc: 'Mushrooms · mozzarella · cheddar · toum' },
  { id: 'pn4', cat: 'panini', name: 'Tangy Cheese Paneer',  price: 349, emoji: '🌶️', desc: 'Paneer · cheddar · jalapeño · tikka sauce' },
  { id: 'pn3', cat: 'panini', name: 'Pesto Mozzarella',     price: 389, emoji: '🍅', desc: 'Pesto · sun-dried tomato · roasted pepper' },
  { id: 'pn2', cat: 'panini', name: 'Tofu Katsu',           price: 389, emoji: '🥪', desc: 'Panko tofu · cabbage · katsu sauce' },

  // ---------- HEALTHY SIGNATURE MEALS ----------
  ...MEAL_FLAVOURS.flatMap((f) => MEAL_BASES.map((b) => ({
    id: `hm-${f.key}-${b.key}`, cat: 'meals', name: `${f.name} ${b.name}`, price: b.price,
    emoji: f.emoji, desc: `${b.note} · ${f.desc}`,
  }))),

  // ---------- MEAL ADD-ONS ----------
  { id: 'ad1', cat: 'addons', name: 'Extra Dressing',     price: 40,  emoji: '🥣', desc: 'Add-on for healthy meals' },
  { id: 'ad2', cat: 'addons', name: 'Extra Toppings',     price: 50,  emoji: '🥗', desc: 'Add-on for healthy meals' },
  { id: 'ad3', cat: 'addons', name: 'Feta / Mozzarella',  price: 60,  emoji: '🧀', desc: 'Add-on for healthy meals' },
  { id: 'ad4', cat: 'addons', name: 'Avocado',            price: 70,  emoji: '🥑', desc: 'Add-on for healthy meals' },
  { id: 'ad5', cat: 'addons', name: 'Extra Protein',      price: 100, emoji: '💪', desc: 'Add-on for healthy meals' },

  // ---------- HOT CLASSICS ----------
  { id: 'hc0', cat: 'hot', name: 'MiHo Tea',    price: 60,  emoji: '🫖', desc: 'A comforting cup of tea' },
  { id: 'hc1', cat: 'hot', name: 'Espresso',    price: 129, emoji: '☕', desc: 'Rich, concentrated shot' },
  { id: 'hc2', cat: 'hot', name: 'Long Black',  price: 169, emoji: '☕', desc: 'Espresso over hot water' },
  { id: 'hc3', cat: 'hot', name: 'Cortado',     price: 179, emoji: '☕', desc: 'Espresso + a little steamed milk' },
  { id: 'hc4', cat: 'hot', name: 'Cappuccino',  price: 219, emoji: '☕', desc: 'Steamed milk + smooth foam' },
  { id: 'hc6', cat: 'hot', name: 'Flat White',  price: 219, emoji: '☕', desc: 'Silky steamed milk' },
  { id: 'hc5', cat: 'hot', name: 'Café Latte',  price: 229, emoji: '☕', desc: 'Silky steamed milk' },
  { id: 'hc7', cat: 'hot', name: 'Mocha',       price: 249, emoji: '🍫', desc: 'Espresso + chocolate + milk' },

  // ---------- HOT CHOCOLATES ----------
  { id: 'hh3', cat: 'choc', name: 'THICCC',                price: 239, emoji: '🍫', desc: 'Extra-thick, real dark chocolate' },
  { id: 'hh2', cat: 'choc', name: 'Nutella Hot Chocolate', price: 269, emoji: '🌰', desc: 'Hot chocolate blended with Nutella' },

  // ---------- COLD ICONS ----------
  { id: 'ci1', cat: 'cold', name: 'Iced Americano',   price: 169, emoji: '🧊', desc: 'Espresso, chilled water, ice' },
  { id: 'ci3', cat: 'cold', name: 'Iced Flat White',  price: 219, emoji: '🧋', desc: 'Espresso, chilled milk, ice' },
  { id: 'ci2', cat: 'cold', name: 'Iced Latte',       price: 229, emoji: '🧋', desc: 'Espresso, chilled milk, ice' },
  { id: 'ci4', cat: 'cold', name: 'Iced Mocha',       price: 249, emoji: '🧋', desc: 'Espresso, chocolate, chilled milk' },

  // ---------- MATCHAS (whisked fresh) ----------
  { id: 'mt1', cat: 'matcha', name: 'Classic Matcha Latte', price: 279, emoji: '🍵', desc: 'Japanese matcha + milk' },
  { id: 'mt2', cat: 'matcha', name: 'Strawberry Matcha',    price: 299, emoji: '🍓', desc: 'Matcha + strawberry + milk' },
  { id: 'mt3', cat: 'matcha', name: 'Mango Velvet Matcha',  price: 299, emoji: '🥭', desc: 'Matcha + mango + milk' },
  { id: 'mt5', cat: 'matcha', name: 'Matcha Mocha',         price: 299, emoji: '🍫', desc: 'Matcha + chocolate + chilled milk' },

  // ---------- MIHO SIGNATURES ----------
  { id: 'ms1', cat: 'signature', name: 'MiHo Biscoff Iced Latte',    price: 249, emoji: '🍪', desc: 'Iced latte + Biscoff caramel' },
  { id: 'ms2', cat: 'signature', name: 'MiHo Melbourne Iced Cloud',  price: 269, emoji: '☁️', desc: 'Iced coffee + creamy cloud' },
  { id: 'ms3', cat: 'signature', name: 'MiHo Biscoff Matcha Latte',  price: 299, emoji: '🍵', desc: 'Matcha + Biscoff + cream crumble' },
  { id: 'ms4', cat: 'signature', name: 'MiHo Matcha Ice Cloud',      price: 319, emoji: '☁️', desc: 'Matcha + chilled milk + creamy cloud' },

  // ---------- SWEET TOOTH ----------
  { id: 'st1', cat: 'sweet', name: 'Chocolate Brownie',         price: 179, emoji: '🍫', desc: 'Chocolate sauce + shavings' },
  { id: 'st2', cat: 'sweet', name: 'Classic Butter Croissant',  price: 189, emoji: '🥐', desc: 'Flaky, buttery layers' },
  { id: 'st3', cat: 'sweet', name: 'Nutella Banana Waffle',     price: 199, emoji: '🧇', desc: 'Nutella + fresh banana' },
  { id: 'st4', cat: 'sweet', name: 'Chocolate Waffle Sundae',   price: 229, emoji: '🍨', desc: 'Vanilla ice cream + choc sauce' },
  { id: 'st5', cat: 'sweet', name: 'Biscoff Nutella Croissant', price: 299, emoji: '🥐', desc: 'Nutella + Biscoff + crushed biscuit' },
].map((m) => ({ img: '', ...m }));

/* ================================================================
   CHOICES — when staff add one of these items, a pop-up asks for the
   choice first (it shows on the bill and the kitchen screen).
   cats:   which categories it applies to
   idEnds: optional — only items whose id ends with this (e.g. bowls)
   A choice can be plain text, or { label, priceKey } to use another price
   from the item (e.g. 'price2' for two slabs).
================================================================ */
const ITEM_OPTIONS = [
  { cats: ['meals'], name: 'Protein', choices: ['Grilled tofu (vegan)', 'Lentil falafel (vegan)', 'Spicy paneer', 'Herb paneer'] },
  { cats: ['meals'], idEnds: '-bowl', name: 'Grain', choices: ['Quinoa', 'Pasta', 'Brown rice', 'Rice'] },
  { cats: ['toast'], name: 'Size', choices: ['One slab', { label: 'Two slabs', priceKey: 'price2' }] },
  { cats: ['toast'], name: 'Bread', choices: ['Sourdough', 'Focaccia'] },
];
const optionsFor = (m) => ITEM_OPTIONS.filter((g) => g.cats.includes(m.cat) && (!g.idEnds || m.id.endsWith(g.idEnds)));
