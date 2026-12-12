"""Demo catalogs for the two presets (FR-DEMO-2). Aliases in English, Urdu script and Roman Urdu
(FR-BOT-4). All names and numbers are made up (FR-DEMO-3). Money in paisa.
"""
from __future__ import annotations

R = 100  # paisa per rupee

BUSINESSES = {
    "home_bakery": dict(
        name="Meethi Bakery (Demo)", type="home_bakery", capacity_per_day=8, capacity_per_slot=None, slot_minutes=60,
        opening_hour=10, closing_hour=22, advance_percent=50, delivery_fee_paisa=200 * R,
        payment_instructions="JazzCash/Easypaisa 0300-0000000 (demo).", owner_contact="+920000000999",
        rider_contact="+920000000888", supported_languages=["en", "ur"], default_language="ur",
    ),
    "restaurant": dict(
        name="Karahi Corner (Demo)", type="restaurant", capacity_per_day=80, capacity_per_slot=12, slot_minutes=60,
        opening_hour=12, closing_hour=24, advance_percent=0, delivery_fee_paisa=150 * R,
        payment_instructions="", owner_contact="+920000000999", rider_contact="+920000000888",
        supported_languages=["en", "ur"], default_language="ur", enabled_modules=[],
    ),
    "general": dict(
        name="Noor General Store (Demo)", type="general", capacity_per_day=40, capacity_per_slot=None, slot_minutes=60,
        opening_hour=9, closing_hour=23, advance_percent=0, delivery_fee_paisa=100 * R,
        payment_instructions="JazzCash/Easypaisa 0300-0000000 (demo), or cash on delivery.", owner_contact="+920000000999",
        rider_contact="+920000000888", supported_languages=["en", "ur"], default_language="ur", enabled_modules=[],
    ),
}

# Snack items shared by both presets (Appendix B sample: "12 samosay aur 2 chai")
SNACKS = [
    dict(name="Aloo Samosa", category="Snacks", price=60, unit="piece",
         aliases={"en": ["samosa", "samosas", "aloo samosa", "potato samosa"],
                  "roman": ["samosay", "samose", "samosey", "smosa", "smosay", "samoosa"],
                  "ur": ["سموسہ", "سموسے", "سموسا"]},
         recipe={"Potatoes": 0.05, "Flour": 0.03, "Cooking oil": 0.02}),
    dict(name="Chai", category="Drinks", price=120, unit="cup",
         aliases={"en": ["chai", "tea", "teas", "doodh patti", "milk tea"], "roman": ["chaye", "chaey", "chae", "chay"],
                  "ur": ["چائے", "چاے"]},
         recipe={"Milk": 0.2, "Tea leaves": 0.01, "Sugar": 0.015}),
]

PRODUCTS = {
    "home_bakery": [
        dict(name="Chocolate Cake", category="Cakes", price=2800, unit="kg",
             aliases={"en": ["chocolate cake", "choc cake", "chocolate"], "roman": ["choclate cake", "chaklet cake", "chocolat cake", "chocolate wala cake"],
                      "ur": ["چاکلیٹ کیک", "چاکلیٹ"]},
             photo="/static/catalog/chocolate-cake.svg",
             recipe={"Flour": 0.3, "Sugar": 0.25, "Eggs": 4, "Butter": 0.15, "Cocoa powder": 0.1, "Fresh cream": 0.2}),
        dict(name="Red Velvet Cake", category="Cakes", price=3200, unit="kg",
             aliases={"en": ["red velvet", "red velvet cake"], "roman": ["red welvet", "red velvat"], "ur": ["ریڈ ویلویٹ", "ریڈ ویلویٹ کیک"]},
             photo="/static/catalog/red-velvet-cake.svg",
             recipe={"Flour": 0.3, "Sugar": 0.25, "Eggs": 4, "Butter": 0.15, "Cream cheese": 0.2}),
        dict(name="Pineapple Cake", category="Cakes", price=2400, unit="kg",
             aliases={"en": ["pineapple cake", "pineapple"], "roman": ["ananas cake", "pine apple cake", "pinapple cake"], "ur": ["پائن ایپل کیک", "انناس کیک"]},
             photo="/static/catalog/pineapple-cake.svg",
             recipe={"Flour": 0.3, "Sugar": 0.2, "Eggs": 3, "Fresh cream": 0.3}),
        dict(name="Cupcake", category="Cupcakes", price=250, unit="piece",
             aliases={"en": ["cupcake", "cupcakes", "cup cake", "cup cakes"], "roman": ["kapcake"], "ur": ["کپ کیک", "کپ کیکس"]},
             photo="/static/catalog/cupcake.svg",
             recipe={"Flour": 0.04, "Sugar": 0.03, "Eggs": 0.5, "Butter": 0.02}),
        dict(name="Fudge Brownie", category="Brownies", price=300, unit="piece",
             aliases={"en": ["brownie", "brownies", "fudge brownie"], "roman": ["brauni", "browni"], "ur": ["براؤنی", "براونی"]},
             recipe={"Flour": 0.03, "Sugar": 0.04, "Cocoa powder": 0.02, "Butter": 0.03}),
        dict(name="Cookies Box", category="Cookies", price=1200, unit="box",
             aliases={"en": ["cookies", "cookie", "cookies box", "box of cookies"], "roman": ["kukies", "cookiz"], "ur": ["کوکیز", "بسکٹ"]},
             recipe={"Flour": 0.25, "Sugar": 0.15, "Butter": 0.12}),
        *SNACKS,
    ],
    "restaurant": [
        dict(name="Chicken Karahi", category="Karahi", price=2400, unit="piece",
             aliases={"en": ["chicken karahi", "karahi", "chicken karhai", "chicken kadai"],
                      "roman": ["chicken karai", "murgh karahi", "chikan karahi", "karhai", "kadahi", "karahi chicken"],
                      "ur": ["چکن کڑاہی", "کڑاہی", "مرغ کڑاہی"]},
             variants=[dict(name="half", price_delta_paisa=-1100 * R, aliases=["half", "aadhi", "adhi", "aadha", "half kg", "aadha kg", "آدھی", "آدھا", "ہاف"]),
                       dict(name="full", price_delta_paisa=0, aliases=["full", "poori", "puri", "1 kg", "ek kg", "فل", "پوری"])],
             recipe={"Chicken": 1.0, "Tomatoes": 0.4, "Cooking oil": 0.15, "Yogurt": 0.1}),
        dict(name="Mutton Karahi", category="Karahi", price=3800, unit="piece",
             aliases={"en": ["mutton karahi", "mutton karhai"], "roman": ["gosht karahi", "mutton karai"], "ur": ["مٹن کڑاہی", "گوشت کڑاہی"]},
             variants=[dict(name="half", price_delta_paisa=-1800 * R, aliases=["half", "aadhi", "adhi", "aadha", "آدھی", "ہاف"]),
                       dict(name="full", price_delta_paisa=0, aliases=["full", "poori", "فل"])],
             recipe={"Mutton": 1.0, "Tomatoes": 0.4, "Cooking oil": 0.15}),
        dict(name="Chicken Biryani", category="Rice", price=450, unit="plate",
             aliases={"en": ["biryani", "chicken biryani", "biriyani"], "roman": ["biryni", "baryani", "biriani"], "ur": ["بریانی", "چکن بریانی"]},
             recipe={"Rice": 0.2, "Chicken": 0.15, "Cooking oil": 0.03, "Yogurt": 0.03}),
        dict(name="Seekh Kabab", category="BBQ", price=600, unit="plate",
             aliases={"en": ["seekh kabab", "seekh kebab", "kabab", "kebab"], "roman": ["seekh kabob", "sikh kabab"], "ur": ["سیخ کباب", "کباب"]},
             recipe={"Mutton": 0.25}),
        dict(name="Raita", category="Sides", price=100, unit="piece",
             aliases={"en": ["raita"], "roman": ["rayta", "raitha"], "ur": ["رائتہ", "رایتہ"]},
             recipe={"Yogurt": 0.15}),
        dict(name="Naan", category="Bread", price=40, unit="piece",
             aliases={"en": ["naan", "nan", "naans", "nans"], "roman": ["naane"], "ur": ["نان"]},
             recipe={"Flour": 0.12}),
        dict(name="Roti", category="Bread", price=25, unit="piece",
             aliases={"en": ["roti", "chapati", "rotis"], "roman": ["rotiyan", "chapatti"], "ur": ["روٹی", "روٹیاں"]},
             recipe={"Flour": 0.08}),
        dict(name="Coke", category="Drinks", price=250, unit="bottle",
             aliases={"en": ["coke", "coca cola", "cola", "cold drink", "soft drink"], "roman": ["kok", "botal"], "ur": ["کوک", "کولڈ ڈرنک"]},
             variants=[dict(name="1.5 litre", price_delta_paisa=0, aliases=["1.5 litre", "1.5 liter", "1.5 ltr", "1.5 l", "1.5l", "derh litre", "dedh litre", "ڈیڑھ لیٹر"]),
                       dict(name="500 ml", price_delta_paisa=-150 * R, aliases=["500 ml", "500ml", "0.5 litre", "half litre", "aadha litre", "آدھا لیٹر"]),
                       dict(name="regular", price_delta_paisa=-180 * R, aliases=["regular", "can", "small", "chhoti", "چھوٹی"])],
             recipe={"Coke bottles": 1}),
        *SNACKS,
    ],
}

def _g(name, cat, price, unit, en, roman, ur, stock):
    return dict(name=name, category=cat, price=price, unit=unit, aliases={"en": en, "roman": roman, "ur": ur},
                recipe={stock: 1})


PRODUCTS["general"] = [
    _g("Atta 10kg Bag", "Grocery", 1450, "bag", ["atta", "flour", "atta bag", "flour bag"], ["aata", "atay ka thaila"], ["آٹا"], "Atta 10kg bags"),
    _g("Basmati Rice 5kg", "Grocery", 2100, "bag", ["rice", "basmati", "rice bag"], ["chawal", "chawal ka thaila"], ["چاول"], "Rice 5kg bags"),
    _g("Cooking Oil 1L", "Grocery", 620, "bottle", ["oil", "cooking oil", "ghee"], ["tel", "khana pakane ka tel"], ["تیل", "گھی"], "Cooking oil bottles"),
    _g("Sugar 1kg", "Grocery", 170, "kg", ["sugar"], ["cheeni", "chini"], ["چینی"], "Sugar packs"),
    _g("Tea Pack 450g", "Grocery", 950, "pack", ["tea", "tea pack", "patti"], ["chai ki patti", "chaye patti"], ["چائے کی پتی"], "Tea packs"),
    _g("Milk Pack 1L", "Dairy", 230, "litre", ["milk", "milk pack"], ["doodh", "dudh"], ["دودھ"], "Milk packs"),
    _g("Biscuits Family Pack", "Snacks", 180, "pack", ["biscuits", "biscuit", "cookies pack"], ["biskut", "biscut"], ["بسکٹ"], "Biscuit packs"),
    _g("Soap Bar", "Household", 120, "piece", ["soap", "soap bar"], ["sabun", "saabun"], ["صابن"], "Soap bars"),
]

# name -> (quantity, unit, low_stock_threshold, reorder_quantity, cost_per_unit_rupees)
INVENTORY = {
    "general": {
        "Atta 10kg bags": (25, "bag", 6, 20, 1250), "Rice 5kg bags": (12, "bag", 4, 10, 1800),
        "Cooking oil bottles": (30, "bottle", 8, 24, 540), "Sugar packs": (40, "kg", 10, 40, 150),
        "Tea packs": (15, "pack", 4, 12, 820), "Milk packs": (24, "litre", 8, 24, 205),
        "Biscuit packs": (36, "pack", 10, 36, 140), "Soap bars": (48, "piece", 12, 48, 95),
    },
    "home_bakery": {
        "Flour": (12, "kg", 3, 10, 160), "Sugar": (8, "kg", 2, 10, 170), "Eggs": (60, "piece", 18, 60, 30),
        "Butter": (3, "kg", 1, 3, 2200), "Cocoa powder": (0.35, "kg", 0.3, 1, 3000), "Fresh cream": (4, "litre", 1, 4, 900),
        "Cream cheese": (1.5, "kg", 0.5, 2, 2800), "Potatoes": (6, "kg", 2, 10, 120), "Cooking oil": (5, "litre", 1.5, 5, 600),
        "Milk": (10, "litre", 3, 10, 220), "Tea leaves": (1, "kg", 0.25, 1, 1800),
    },
    "restaurant": {
        "Chicken": (14, "kg", 5, 20, 750), "Mutton": (6, "kg", 2, 8, 2400), "Tomatoes": (10, "kg", 3, 10, 150),
        "Cooking oil": (15, "litre", 4, 10, 600), "Yogurt": (8, "kg", 2, 8, 300), "Rice": (20, "kg", 5, 25, 380),
        "Flour": (25, "kg", 6, 25, 160), "Coke bottles": (8, "piece", 6, 24, 180), "Potatoes": (10, "kg", 3, 10, 120),
        "Milk": (12, "litre", 4, 12, 220), "Tea leaves": (1.5, "kg", 0.3, 1, 1800), "Sugar": (6, "kg", 2, 6, 170),
    },
}

# Fake customers with a mix of language preferences (FR-DEMO-1, FR-DEMO-3)
CUSTOMERS = [
    dict(name="Sana Demo", phone_or_handle="+920000000101", language_preference="ur", preferred_script="latin"),
    dict(name="Bilal Demo", phone_or_handle="+920000000102", language_preference="en", preferred_script="latin"),
    dict(name="عائشہ ڈیمو", phone_or_handle="+920000000103", language_preference="ur", preferred_script="urdu"),
    dict(name="Hamza Demo", phone_or_handle="+920000000104", language_preference="ur", preferred_script="latin"),
    dict(name="Zara Demo", phone_or_handle="+920000000105", language_preference="en", preferred_script="latin"),
    dict(name="New Customer (Demo)", phone_or_handle="+920000000199", language_preference="unset", preferred_script="latin"),
]
