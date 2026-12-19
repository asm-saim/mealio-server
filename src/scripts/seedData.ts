import type { FoodCategory } from "../types/models.js";

const u = (id: string) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`;

// Reused across packages. The seed script checks every URL and reports broken ones.
export const IMG = {
  weddingTable: u("1519167758481-83f550bb49b3"),
  weddingVenue: u("1511795409834-ef04bbd61622"),
  platter: u("1555244162-803834f70033"),
  plated: u("1414235077428-338989a2e8c0"),
  spread: u("1504674900247-0877df9cc836"),
  grill: u("1555939594-58d7cb561ad1"),
  ribs: u("1544025162-d76694265947"),
  salad: u("1540189549336-e6e99c3679fe"),
  party: u("1530103862676-de8c9debad1d"),
  cake: u("1565958011703-44f9829ba187"),
  family: u("1496412705862-e0088f16f791"),
};

export const CATEGORIES = [
  {
    name: "Wedding Catering",
    description: "Grand feasts and traditional menus for weddings, nikah and walima ceremonies.",
    image: IMG.weddingTable,
  },
  {
    name: "Corporate Catering",
    description: "Reliable lunches, buffets and refreshments for meetings, seminars and office events.",
    image: IMG.plated,
  },
  {
    name: "Birthday Party Catering",
    description: "Fun, crowd-pleasing menus for kids and adults, from small parties to big celebrations.",
    image: IMG.party,
  },
  {
    name: "Outdoor Event Catering",
    description: "Grill, barbecue and picnic setups for gardens, rooftops and open-air gatherings.",
    image: IMG.grill,
  },
  {
    name: "Family Gathering Catering",
    description: "Homestyle dishes for reunions, weekend get-togethers and festive family dinners.",
    image: IMG.family,
  },
];

type Item = [name: string, category: FoodCategory, description: string];

export interface SeedPackage {
  name: string;
  category: string; // category slug
  description: string;
  image: string;
  gallery: string[];
  pricePerPerson: number;
  minGuests: number;
  managerIndex: number;
  featured?: boolean;
  additionalInfo?: string;
  menu: Item[];
}

const INFO =
  "Service staff, buffet setup and disposable tableware are included. Transport charges may apply outside Dhaka.";

export const PACKAGES: SeedPackage[] = [
  {
    name: "Royal Wedding Feast",
    category: "wedding-catering",
    description:
      "A lavish multi-course wedding spread built around slow-cooked mutton kacchi biryani, with classic roast, rezala and traditional sweets for a truly royal celebration.",
    image: IMG.weddingTable,
    gallery: [IMG.weddingVenue, IMG.platter],
    pricePerPerson: 2200,
    minGuests: 100,
    managerIndex: 0,
    featured: true,
    additionalInfo: INFO,
    menu: [
      ["Mutton Kacchi Biryani", "main_course", "Slow-cooked mutton layered with aromatic basmati rice"],
      ["Chicken Roast", "main_course", "Rich, mildly sweet roast in a creamy gravy"],
      ["Beef Rezala", "main_course", "Tender beef in a fragrant yogurt-based curry"],
      ["Jali Kabab", "appetizer", "Minced meat kabab wrapped in a golden egg net"],
      ["Borhani", "beverage", "Traditional spiced yogurt drink"],
      ["Firni", "dessert", "Chilled ground-rice pudding with cardamom"],
    ],
  },
  {
    name: "Shahi Walima Banquet",
    category: "wedding-catering",
    description:
      "An elegant walima banquet for large gatherings, featuring morog polao, beef bhuna and a shahi jorda finish, served buffet style with full staff support.",
    image: IMG.weddingVenue,
    gallery: [IMG.weddingTable, IMG.spread],
    pricePerPerson: 1800,
    minGuests: 150,
    managerIndex: 1,
    featured: true,
    additionalInfo: INFO,
    menu: [
      ["Morog Polao", "main_course", "Fragrant polao served with whole roasted chicken"],
      ["Beef Bhuna", "main_course", "Slow-cooked beef in a thick spiced masala"],
      ["Mixed Vegetable Curry", "side", "Seasonal vegetables in a light curry"],
      ["Chicken Tikka", "appetizer", "Charred, marinated chicken pieces"],
      ["Shahi Jorda", "dessert", "Sweet saffron rice with nuts and raisins"],
      ["Soft Drinks & Water", "beverage", "Chilled water and assorted soft drinks"],
    ],
  },
  {
    name: "Intimate Nikah Lunch",
    category: "wedding-catering",
    description:
      "A warm, well-portioned lunch menu for smaller nikah ceremonies, centered on chicken biryani and beef kala bhuna with refreshing sides and rasmalai.",
    image: IMG.weddingVenue,
    gallery: [IMG.platter, IMG.salad],
    pricePerPerson: 1250,
    minGuests: 50,
    managerIndex: 0,
    additionalInfo: INFO,
    menu: [
      ["Chicken Biryani", "main_course", "Fragrant basmati rice with tender chicken"],
      ["Beef Kala Bhuna", "main_course", "Dark, deeply spiced beef cooked low and slow"],
      ["Green Salad", "side", "Cucumber, tomato and onion with lemon"],
      ["Chicken Pakora", "appetizer", "Crisp, golden spiced chicken fritters"],
      ["Rasmalai", "dessert", "Soft cheese dumplings in sweet saffron milk"],
      ["Lemon Mint Cooler", "beverage", "Fresh lemon and mint over ice"],
    ],
  },
  {
    name: "Executive Working Lunch",
    category: "corporate-catering",
    description:
      "Neatly packed, balanced lunch boxes for meetings and trainings: grilled chicken rice bowls, fresh salad, spring rolls and fruit, delivered on time.",
    image: IMG.plated,
    gallery: [IMG.salad, IMG.spread],
    pricePerPerson: 480,
    minGuests: 20,
    managerIndex: 1,
    featured: true,
    additionalInfo: "Individually packed boxes with cutlery. Delivery within Dhaka city is included.",
    menu: [
      ["Grilled Chicken Rice Bowl", "main_course", "Herb-grilled chicken over seasoned rice"],
      ["Mixed Green Salad", "side", "Crisp greens with a light vinaigrette"],
      ["Vegetable Spring Rolls", "appetizer", "Crunchy rolls with a sweet chili dip"],
      ["Fresh Fruit Cup", "dessert", "Seasonal fruit, cut fresh"],
      ["Orange Juice", "beverage", "Chilled orange juice"],
    ],
  },
  {
    name: "Conference Premium Buffet",
    category: "corporate-catering",
    description:
      "A full-service buffet for conferences and company events with beef tehari, butter chicken, live tea and coffee, and a refined dessert table.",
    image: IMG.spread,
    gallery: [IMG.plated, IMG.platter],
    pricePerPerson: 850,
    minGuests: 40,
    managerIndex: 0,
    additionalInfo: INFO,
    menu: [
      ["Beef Tehari", "main_course", "Mustard-oil rice cooked with tender beef"],
      ["Butter Chicken", "main_course", "Creamy tomato gravy with soft chicken"],
      ["Garden Salad", "side", "Seasonal vegetables with house dressing"],
      ["Cheese Samosa", "appetizer", "Flaky pastry filled with spiced cheese"],
      ["Caramel Pudding", "dessert", "Silky pudding with caramel glaze"],
      ["Tea & Coffee Station", "beverage", "Fresh tea and coffee served throughout"],
    ],
  },
  {
    name: "Birthday Fiesta",
    category: "birthday-party-catering",
    description:
      "A cheerful birthday menu with crispy chicken fry, fried rice, nuggets and chocolate cupcakes. Easy, tasty and loved by guests of every age.",
    image: IMG.party,
    gallery: [IMG.cake, IMG.platter],
    pricePerPerson: 450,
    minGuests: 30,
    managerIndex: 1,
    featured: true,
    additionalInfo: "Includes simple table setup. Birthday cake can be added on request.",
    menu: [
      ["Chicken Fried Rice", "main_course", "Wok-tossed rice with egg and vegetables"],
      ["Crispy Chicken Fry", "main_course", "Golden fried chicken with a spiced crust"],
      ["French Fries", "side", "Hot, salted and extra crispy"],
      ["Chicken Nuggets", "appetizer", "Crunchy bites with a tangy dip"],
      ["Chocolate Cupcakes", "dessert", "Soft cupcakes with chocolate frosting"],
      ["Fruit Punch", "beverage", "Sweet, fruity and chilled"],
    ],
  },
  {
    name: "Kids Party Combo",
    category: "birthday-party-catering",
    description:
      "Kid-friendly favorites for younger guests: mini burgers, creamy pasta, potato wedges and ice cream cups, portioned for small appetites.",
    image: IMG.cake,
    gallery: [IMG.party, IMG.spread],
    pricePerPerson: 380,
    minGuests: 20,
    managerIndex: 0,
    additionalInfo: "Menu is mild and nut-free. Colorful serving ware included.",
    menu: [
      ["Mini Cheese Burgers", "main_course", "Soft buns with juicy patties and cheese"],
      ["Creamy Pasta", "main_course", "Penne in a mild white sauce"],
      ["Potato Wedges", "side", "Oven-baked and lightly seasoned"],
      ["Fruit Skewers", "appetizer", "Colorful fruit on easy-to-hold sticks"],
      ["Ice Cream Cups", "dessert", "Vanilla and chocolate scoops"],
      ["Mango Smoothie", "beverage", "Thick, cold and naturally sweet"],
    ],
  },
  {
    name: "Celebration Dinner",
    category: "birthday-party-catering",
    description:
      "A sit-down style dinner for milestone birthdays and anniversaries, with chicken biryani, beef curry, seekh kabab and a black forest dessert.",
    image: IMG.platter,
    gallery: [IMG.plated, IMG.cake],
    pricePerPerson: 700,
    minGuests: 40,
    managerIndex: 1,
    additionalInfo: INFO,
    menu: [
      ["Chicken Biryani", "main_course", "Aromatic rice layered with spiced chicken"],
      ["Beef Curry", "main_course", "Slow-simmered beef in a rich masala"],
      ["Mixed Vegetable Fry", "side", "Lightly spiced seasonal vegetables"],
      ["Chicken Seekh Kabab", "appetizer", "Skewered minced chicken, grilled"],
      ["Black Forest Slices", "dessert", "Layered chocolate and cherry cake"],
      ["Sweet Lassi", "beverage", "Cool, creamy yogurt drink"],
    ],
  },
  {
    name: "BBQ Garden Party",
    category: "outdoor-event-catering",
    description:
      "Live grill catering for garden and rooftop events: chicken tikka, beef seekh kabab, corn on the cob and fresh lemonade, cooked right in front of your guests.",
    image: IMG.grill,
    gallery: [IMG.ribs, IMG.salad],
    pricePerPerson: 950,
    minGuests: 30,
    managerIndex: 0,
    featured: true,
    additionalInfo: "Includes live grill station, chef and gas setup. Venue needs open or well-ventilated space.",
    menu: [
      ["Grilled Chicken Tikka", "main_course", "Yogurt-marinated chicken, charred on the grill"],
      ["Beef Seekh Kabab", "main_course", "Juicy skewers with herbs and spices"],
      ["Grilled Corn", "side", "Buttered corn on the cob with lime"],
      ["Coleslaw & Naan", "side", "Creamy slaw with warm naan"],
      ["Chicken Wings", "appetizer", "Smoky, sticky glazed wings"],
      ["Grilled Pineapple", "dessert", "Caramelized pineapple with cinnamon"],
      ["Fresh Lemonade", "beverage", "Tart, sweet and ice cold"],
    ],
  },
  {
    name: "Picnic & Grill Basket",
    category: "outdoor-event-catering",
    description:
      "Grab-and-go picnic baskets for parks and day trips, with grilled drumsticks, sandwiches, pasta salad and brownie bites, packed to travel well.",
    image: IMG.ribs,
    gallery: [IMG.grill, IMG.family],
    pricePerPerson: 600,
    minGuests: 25,
    managerIndex: 1,
    additionalInfo: "Insulated baskets and picnic mats available on request.",
    menu: [
      ["Chicken Sandwich Box", "main_course", "Soft bread, roast chicken and fresh crunch"],
      ["Grilled Drumsticks", "main_course", "Smoky, juicy and easy to eat by hand"],
      ["Pasta Salad", "side", "Cold pasta with vegetables and herbs"],
      ["Cheese Sticks", "appetizer", "Golden and gooey"],
      ["Brownie Bites", "dessert", "Fudgy chocolate squares"],
      ["Iced Tea", "beverage", "Lightly sweet lemon iced tea"],
    ],
  },
  {
    name: "Family Reunion Platter",
    category: "family-gathering-catering",
    description:
      "A generous homestyle spread for family reunions with chicken tehari, beef bhuna, dal and a fuchka corner, finished with creamy payesh and cold borhani.",
    image: IMG.family,
    gallery: [IMG.spread, IMG.platter],
    pricePerPerson: 520,
    minGuests: 20,
    managerIndex: 0,
    featured: true,
    additionalInfo: INFO,
    menu: [
      ["Chicken Tehari", "main_course", "Mustard-oil rice with tender chicken pieces"],
      ["Beef Bhuna", "main_course", "Thick, spicy and slow-cooked"],
      ["Dal Fry", "side", "Tempered lentils with garlic and chili"],
      ["Seasonal Salad", "side", "Fresh cut vegetables with lemon"],
      ["Fuchka Corner", "appetizer", "Crisp shells with tangy tamarind filling"],
      ["Payesh", "dessert", "Creamy rice pudding with jaggery"],
      ["Borhani", "beverage", "Spiced yogurt drink to finish the meal"],
    ],
  },
  {
    name: "Weekend Family Feast",
    category: "family-gathering-catering",
    description:
      "A relaxed weekend menu with plain polao, chicken roast and mixed vegetables, plus chotpoti to start and sweet yogurt to end. Comfort food, done well.",
    image: IMG.spread,
    gallery: [IMG.family, IMG.platter],
    pricePerPerson: 420,
    minGuests: 15,
    managerIndex: 1,
    additionalInfo: "Perfect for gatherings at home. Serving dishes are provided and collected after the event.",
    menu: [
      ["Plain Polao", "main_course", "Fluffy, lightly fragrant rice"],
      ["Chicken Roast", "main_course", "Tender chicken in a mildly sweet gravy"],
      ["Mixed Vegetables", "side", "Lightly spiced seasonal vegetables"],
      ["Chotpoti", "appetizer", "Tangy chickpea snack with egg and onion"],
      ["Sweet Yogurt", "dessert", "Traditional set yogurt with jaggery"],
      ["Soft Drinks", "beverage", "Assorted chilled soft drinks"],
    ],
  },
];