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
const MENU_VERSION = 2;

const CATEGORIES = [
  { id: 'small',     name: 'Small Plates',      icon: '🍟' },
  { id: 'toast',     name: 'Open Toasts',       icon: '🥑' },
  { id: 'panini',    name: 'Paninis',           icon: '🥪' },
  { id: 'meals',     name: 'Healthy Meals',     icon: '🥗' },
  { id: 'addons',    name: 'Meal Add-ons',      icon: '➕' },
  { id: 'hot',       name: 'Hot Classics',      icon: '☕' },
  { id: 'cold',      name: 'Cold Icons',        icon: '🧊' },
  { id: 'signature', name: 'MiHo Signatures',   icon: '✨' },
  { id: 'choc',      name: 'Hot Chocolate',     icon: '🍫' },
  { id: 'matcha',    name: 'Matcha',            icon: '🍵' },
  { id: 'smoothie',  name: 'Smoothies',         icon: '🥤' },
  { id: 'sweet',     name: 'Sweet Tooth',       icon: '🧇' },
];

// Healthy Signature Meals: every flavour comes as Wrap / Salad / Bowl.
// Staff write the protein (tofu, falafel, spicy paneer, herb paneer) and,
// for bowls, the grain (quinoa, pasta, brown rice, rice) in the order note.
const MEAL_FLAVOURS = [
  { key: 'mex', name: 'Mexican Fiesta',  emoji: '🌮', desc: 'Guacamole, black beans, corn salsa · chipotle-lime / chimichurri' },
  { key: 'ita', name: 'Italian Garden',  emoji: '🫒', desc: 'Cannellini, broccoli, peppers, caponata · pesto / garlic toum' },
  { key: 'ind', name: 'Indian Harvest',  emoji: '🌶️', desc: 'Masala hummus, sweet potato, sprouts · tikka / mint chutney' },
  { key: 'per', name: 'Peri Peri Fire',  emoji: '🔥', desc: 'Tomato hummus, tzatziki, broccoli · peri-peri / garlic toum' },
];
const MEAL_BASES = [
  { key: 'wrap',  name: 'Wrap',  price: 339, note: 'Whole-wheat wrap' },
  { key: 'salad', name: 'Salad', price: 379, note: 'Lettuce base' },
  { key: 'bowl',  name: 'Bowl',  price: 399, note: 'Pick grain + protein' },
];

const DEFAULT_MENU = [
  // ---------- SMALL PLATES ----------
  { id: 'sp1', cat: 'small', name: 'Peri Peri Fries',           price: 179, emoji: '🍟', desc: 'Peri-peri seasoning · signature dip' },
  { id: 'sp2', cat: 'small', name: 'Garlic Herb Bread',         price: 179, emoji: '🥖', desc: 'Garlic cheese butter · herbs · signature dip' },
  { id: 'sp3', cat: 'small', name: 'Crispy Potato Rösti',       price: 199, emoji: '🥔', desc: 'Served with signature dip' },
  { id: 'sp4', cat: 'small', name: 'MiHo Special Pesto Bread',  price: 219, emoji: '🌿', desc: 'Focaccia · basil pesto · mozzarella' },
  { id: 'sp5', cat: 'small', name: 'Herb-Crusted Paneer Bites', price: 239, emoji: '🧀', desc: 'Paneer · herb crust · signature dip' },

  // ---------- OPEN TOASTS (choice of sourdough or focaccia — write in note) ----------
  { id: 'ot1', cat: 'toast', name: 'The Daily',               price: 199, emoji: '🥑', desc: 'Avocado · butter · sesame · pepper' },
  { id: 'ot2', cat: 'toast', name: 'Creamy Mushroom Toast',   price: 279, emoji: '🍄', desc: 'Garlic mushrooms · cream cheese · herbs' },
  { id: 'ot3', cat: 'toast', name: 'Beetroot Chickpea Toast', price: 279, emoji: '🫜', desc: 'Beetroot hummus · chickpeas · feta · mint' },
  { id: 'ot4', cat: 'toast', name: 'Aussie Smashed Avo',      price: 299, emoji: '🥑', desc: 'Avocado · tomato · feta · pickled onion' },

  // ---------- PANINIS (focaccia) ----------
  { id: 'pn1', cat: 'panini', name: 'Mushroom Melt',        price: 279, emoji: '🍄', desc: 'Mushrooms · mozzarella · cheddar · toum' },
  { id: 'pn2', cat: 'panini', name: 'Tofu Katsu',           price: 289, emoji: '🥪', desc: 'Panko tofu · cabbage · katsu sauce' },
  { id: 'pn3', cat: 'panini', name: 'Pesto Mozzarella',     price: 319, emoji: '🍅', desc: 'Pesto · sun-dried tomato · peppers' },
  { id: 'pn4', cat: 'panini', name: 'Tangy Cheese Paneer',  price: 339, emoji: '🌶️', desc: 'Paneer · cheddar · jalapeño · tikka sauce' },

  // ---------- HEALTHY SIGNATURE MEALS (built from the lists above) ----------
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
  { id: 'hc1', cat: 'hot', name: 'Espresso',    price: 139, emoji: '☕', desc: 'Rich, concentrated shot' },
  { id: 'hc2', cat: 'hot', name: 'Long Black',  price: 169, emoji: '☕', desc: 'Espresso over hot water' },
  { id: 'hc3', cat: 'hot', name: 'Cortado',     price: 179, emoji: '☕', desc: 'Espresso + a little steamed milk' },
  { id: 'hc4', cat: 'hot', name: 'Cappuccino',  price: 219, emoji: '☕', desc: 'Steamed milk + foam' },
  { id: 'hc5', cat: 'hot', name: 'Café Latte',  price: 219, emoji: '☕', desc: 'Silky steamed milk' },
  { id: 'hc6', cat: 'hot', name: 'Flat White',  price: 229, emoji: '☕', desc: 'Velvety microfoam' },
  { id: 'hc7', cat: 'hot', name: 'Mocha',       price: 249, emoji: '🍫', desc: 'Espresso + chocolate + milk' },

  // ---------- COLD ICONS ----------
  { id: 'ci1', cat: 'cold', name: 'Iced Americano',   price: 159, emoji: '🧊', desc: 'Espresso, chilled water, ice' },
  { id: 'ci2', cat: 'cold', name: 'Iced Latte',       price: 199, emoji: '🧋', desc: 'Espresso, chilled milk, ice' },
  { id: 'ci3', cat: 'cold', name: 'Iced Flat White',  price: 209, emoji: '🧋', desc: 'Espresso, chilled milk' },
  { id: 'ci4', cat: 'cold', name: 'Iced Mocha',       price: 229, emoji: '🧋', desc: 'Espresso, chocolate, chilled milk' },

  // ---------- MIHO SIGNATURES ----------
  { id: 'ms1', cat: 'signature', name: 'MiHo Biscoff Iced Latte',    price: 229, emoji: '🍪', desc: 'Iced latte + Biscoff caramel' },
  { id: 'ms2', cat: 'signature', name: 'MiHo Melbourne Iced Cloud',  price: 249, emoji: '☁️', desc: 'Iced coffee + creamy cloud' },

  // ---------- HOT CHOCOLATE ----------
  { id: 'hh1', cat: 'choc', name: 'Melbourne Hot Chocolate', price: 199, emoji: '🍫', desc: 'Rich chocolate + steamed milk' },
  { id: 'hh2', cat: 'choc', name: 'Nutella Hot Chocolate',   price: 239, emoji: '🌰', desc: 'Hazelnut Nutella richness' },

  // ---------- MATCHA ----------
  { id: 'mt1', cat: 'matcha', name: 'Classic Matcha Latte', price: 279, emoji: '🍵', desc: 'Smooth, earthy latte' },
  { id: 'mt2', cat: 'matcha', name: 'Strawberry Matcha',    price: 299, emoji: '🍓', desc: 'Matcha + strawberry' },
  { id: 'mt3', cat: 'matcha', name: 'Mango Velvet Matcha',  price: 299, emoji: '🥭', desc: 'Matcha + smooth mango' },
  { id: 'mt4', cat: 'matcha', name: 'Vanilla Matcha Cloud', price: 319, emoji: '🍦', desc: 'Vanilla matcha + vanilla cream' },

  // ---------- SMOOTHIES ----------
  { id: 'sm1', cat: 'smoothie', name: 'Mango Banana', price: 269, emoji: '🥭', desc: 'Creamy mango + banana' },
  { id: 'sm2', cat: 'smoothie', name: 'Berry-Nana',   price: 289, emoji: '🫐', desc: 'Berries + banana' },
  { id: 'sm3', cat: 'smoothie', name: 'Anti-Aging',   price: 299, emoji: '🍉', desc: 'Refreshing feel-good fruit blend' },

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
================================================================ */
const ITEM_OPTIONS = [
  { cats: ['meals'], name: 'Protein', choices: ['Grilled tofu (vegan)', 'Lentil falafel (vegan)', 'Spicy paneer', 'Herb paneer'] },
  { cats: ['meals'], idEnds: '-bowl', name: 'Grain', choices: ['Quinoa', 'Pasta', 'Brown rice', 'Rice'] },
  { cats: ['toast'], name: 'Bread', choices: ['Sourdough', 'Focaccia'] },
];
const optionsFor = (m) => ITEM_OPTIONS.filter((g) => g.cats.includes(m.cat) && (!g.idEnds || m.id.endsWith(g.idEnds)));
