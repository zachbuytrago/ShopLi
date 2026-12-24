// Guesses a category from a product name (and Open Food Facts categories, when a scan found the product).
// No internet or paid service: brands and words of common sari-sari store goods. The guess only fills the
// Category box; you can always change it. The product library is sorted with these same rules.

type Rule = {
  /** The category name ShopLi creates if your store has nothing similar yet */
  name: string;
  /** Your own category names that mean the same thing (so "Kape" is reused instead of adding "Coffee") */
  aliases: string[];
  /** Brands sold as this kind of product. They are tried first: "Cloud 9 Peanut Butter" is still a chocolate. */
  brands?: RegExp;
  /** Words that say what a product is */
  words?: RegExp;
  /** Open Food Facts category tags, used when the name says nothing */
  off?: string[];
};

// Order matters within each kind of clue: the first rule that matches wins, so flavors ("chicken", "mango") come last.
const RULES: Rule[] = [
  {
    name: 'Cigarettes',
    aliases: ['cigar', 'sigarilyo', 'yosi', 'tobacco'],
    brands: /(?<![a-z0-9])(?:marlboro|(?<!swift )mighty (?!bond)\w+|chesterfield|winston|fortune (?:red|green|white|menthol|lights?)|hope luxury|philip morris|camel|mevius|l&m|more (?:red|menthol)|champion menthol)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:cigarettes?|sigarilyo|yosi|tobacco|vape)(?![a-z0-9])/i,
  },
  {
    name: 'Ice cream and ice',
    aliases: ['ice cream', 'sorbetes'],
    brands: /(?<![a-z0-9])(?:cornetto|nestl[eé] temptations|magnolia gold label|selecta .*(?:cream|cone|cup|\d+)|magnum|creamline|pinipig crunch|drumstick|arce dairy)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:ice ?creams?|sorbetes|popsicles?|sherbet|gelato|ice candy|yelo|ice drop|frozen yogh?urt|sundae)(?![a-z0-9])/i,
    off: ['en:ice-creams', 'en:ice-creams-and-sorbets', 'en:frozen-desserts'],
  },
  {
    name: 'Candies and gum',
    aliases: ['candy', 'candies', 'kendi', 'sweets'],
    brands: /(?<![a-z0-9])(?:kopiko cand\w+|mentos|halls|snow ?bear|maxx|storck|white rabbit|frutos|x\.o\.|viva caramel|judge|bazooka|doublemint|juicy fruit|potchi|dynamite|lipps|champi|pintoora|monami|max's cand\w+|chupa chups|haribo|big ?boy|pintura|fres|werther'?s|tic tac|ricola|starr?burst|skittles)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:cand(?:y|ies)|kendi|gumm(?:y|ies)|lollipops?|lolipops?|gum|marshmallows?|mallows?|caramels?|toffee|butterscotch|polvoron\w?|pastillas|yema|tamarind|sampalo[ck]|jelly ace|nougat|jelly beans?)(?![a-z0-9])/i,
    off: ['en:candies', 'en:chewing-gum', 'en:lollipops', 'en:gummi-candies', 'en:marshmallows'],
  },
  {
    name: 'Shampoo and hair care',
    aliases: ['shampoo', 'hair'],
    brands: /(?<![a-z0-9])(?:sunsilk|head ?& ?shoulders?|head and shoulders?|pantene|cream ?silk|rejoice|tresemm[eé]|clear (?:men|anti-dandruff)|palmolive (?:naturals )?(?:shampoo|conditioner)|bigen|gatsby|vitress|hairtreats|dove men anti\w+|bench fix)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:shampoo|(?<!fabric )(?<!air )conditioner|pomade|hair \w+|keratin)(?![a-z0-9])/i,
    off: ['en:shampoos', 'en:hair-conditioners'],
  },
  {
    name: 'Toothpaste and toothbrush',
    aliases: ['tooth', 'oral'],
    brands: /(?<![a-z0-9])(?:colgate|close-? ?up|hapee|sensodyne|listerine|oral-?b|unique toothpaste|pepsodent)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:toothpaste|toothbrush\w*|sepilyo|mouth ?wash|dental floss)(?![a-z0-9])/i,
    off: ['en:toothpastes', 'en:mouthwashes', 'en:toothbrushes'],
  },
  {
    name: 'Napkins and tissue',
    aliases: ['napkin', 'tissue'],
    brands: /(?<![a-z0-9])(?:modess|whisper|charmee|(?<!\d )sisters|carefree|jeunesse)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:napkins?|panty ?liners?|sanitary pads?|tissues?|wet wipes|wipes|lalawipes|cotton (?:buds|balls)|paper towels?)(?![a-z0-9])/i,
    off: ['en:toilet-papers', 'en:sanitary-napkins'],
  },
  {
    name: 'Diapers and baby needs',
    aliases: ['diaper', 'baby'],
    brands: /(?<![a-z0-9])(?:eq (?:dry|diaper|pants)|pampers|huggies|lampein|happy diaper|johnson'?s baby|cerelac|gerber)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:diapers?|baby (?:oil|powder|cologne|wash|bath|food|lotion|wipes)|feeding bottle)(?![a-z0-9])/i,
    off: ['en:baby-foods', 'en:diapers'],
  },
  {
    name: 'Fabric conditioner',
    aliases: ['fabric', 'fabcon'],
    brands: /(?<![a-z0-9])(?:(?<!with )downy|dawny|del (?:fabric|softener)|surf fab\w+|champion fab\w+)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:fabcon|fabric (?:conditioner|softener)|softener)(?![a-z0-9])/i,
    off: ['en:fabric-softeners'],
  },
  {
    name: 'Dishwashing',
    aliases: ['dish'],
    brands: /(?<![a-z0-9])(?:joy (?:dish\w*|liquid|lemon|kalamansi|antibac|ultra|big|\d+\w*)|axion|smart dish\w*)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:dish ?washing|dishwash|sponge|scrub pad|steel wool)(?![a-z0-9])/i,
    off: ['en:dishwashing-products'],
  },
  {
    name: 'Laundry',
    aliases: ['laundry', 'detergent', 'labada'],
    brands: /(?<![a-z0-9])(?:surf|tide|ariel|champion(?! menthol)|pride (?:powder|bar|detergent)|breeze|bonux|calla|perla|speed (?:blue|white|kalamansi|long)|wings powder|bareta|sulit (?:blue|white)|tina)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:detergent|laundry|labada)(?![a-z0-9])/i,
    off: ['en:laundry-detergents', 'en:detergents'],
  },
  {
    name: 'Cleaners and insect killers',
    aliases: ['cleaner', 'cleaning', 'panlinis', 'insect'],
    brands: /(?<![a-z0-9])(?:zonrox|clorox|domex|lysol|mr\.? mus\w+|baygon|raid|wawang|lion tiger|off lotion|mr\.? clean|glade)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:bleach|muriatic|toilet cleaner|cleaner|katol|insect\w*|mosquito \w+|floor wax|disinfect\w+|walis|laundry brush|trash bags?|air freshener)(?![a-z0-9])/i,
    off: ['en:cleaning-products', 'en:insecticides', 'en:bleaches'],
  },
  {
    name: 'Medicine and first aid',
    aliases: ['medicine', 'gamot', 'pharmacy', 'first aid'],
    brands: /(?<![a-z0-9])(?:salonpas|biogesic|bioflu|neozep|decolgen|alaxan|medicol|dolfenal|diatabs|imodium|kremil\S*|solmux|tuseran|buscopan|saridon|cortal|tempra|efficascent|vicks|katinko|omega pain|band-?aid|betadine|bonamine|casino|biogenic|green cross (?!pure|soap)\w+|family rubbing|myra(?! soap)|centrum|mediplast|fern-?c|poten-?cee|enervon|conzace|c-lium|ceelin|strepsils)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:gauze|bandages?|isop\w* alcohol|(?:ethyl|isopropyl|rubbing) alcohol|alcohol 70\S*|paracetamol|mefenamic|ascorbic|cetirizine|vitamins?|capsules?|(?:\d+|food|dietary) ?(?:tablets?|supplements?)|supplement|ointment|liniment|collagen|glutathione|white flower|aceite de manzanilla|rehydration|face masks?|gamot|\d ?mg)(?![a-z0-9])/i,
    off: ['en:dietary-supplements', 'en:food-supplements', 'en:medicines'],
  },
  {
    name: 'Deodorant and cologne',
    aliases: ['deodorant', 'cologne', 'perfume'],
    brands: /(?<![a-z0-9])(?:rexona|deonat|milcu|axe|nivea deo\w*|dove deo\w*|nenuco|bambini)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:deodorant|deo|cologne|perfume|body (?:spray|mist)|tawas(?! bar)|foot powder|antiperspirant)(?![a-z0-9])/i,
    off: ['en:deodorants', 'en:perfumes'],
  },
  {
    name: 'Bath soap',
    aliases: ['bath soap', 'sabon', 'body soap'],
    brands: /(?<![a-z0-9])(?:safeguard|bioderm|likas|silka papaya|kojie ?san|dr\.? alvin|dr\.? (?:s\.? )?wong'?s?|green cross pure|lux|irish spring|dove (?:white|original|beauty|bar|pink)|palmolive naturals)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:soap|sabon|body wash|shower gel|kojic|hand ?wash)(?![a-z0-9])/i,
    off: ['en:soaps', 'en:shower-gels'],
  },
  {
    name: 'Lotion and skin care',
    aliases: ['lotion', 'skin', 'beauty', 'cosmetic'],
    brands: /(?<![a-z0-9])(?:vaseline(?! shampoo)|nivea|pond'?s|olay|cetaphil|cerave|garnier|eskinol|celeteque|belo|aveeno|maybelline|silka|luxe organix|human nature|gillette|bic|fissan)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:lotion|facial|face \w+|moisturi[sz]\w*|sunscreen|sunblock|spf\s?\d+|serum|toner|lip ?\w+|cream (?:for )?(?:skin|face)|petroleum jelly|razor|shav\w+|cleanser|make-?up|f ?wash|feminine wash|nail \w+)(?![a-z0-9])/i,
    off: ['en:body-care', 'en:hygiene', 'en:face-care', 'en:cosmetics', 'en:body-creams', 'en:sunscreen'],
  },
  {
    name: 'Coffee',
    aliases: ['coffee', 'kape'],
    brands: /(?<![a-z0-9])(?:nescaf[eé]|kopiko|great taste|san mig(?:uel)? (?:coffee|super coffee|strong|super strong|barako|3|sugar ?free)\w*|blend 45|caf[eé] puro|jimm'?s|coffee-? ?mate|barako|starbucks|brewsters?|ucc)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:coffee(?! cand)(?! biscuit)|kape|cappuccino|latte|espresso|macchiato|americano|3 ?-?in-? ?1|creamer)(?![a-z0-9])/i,
    off: ['en:coffees', 'en:instant-coffees', 'en:coffee-drinks', 'en:coffee-creamers'],
  },
  {
    name: 'Energy and sports drinks',
    aliases: ['energy', 'sports drink'],
    brands: /(?<![a-z0-9])(?:cobra|sting|gatorade|pocari|powerade|red ?bull|extra ?joss|monster energy|100 ?plus|lipovitan|aquarius|rockstar)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:energy drinks?|sports? drinks?|electrolytes?)(?![a-z0-9])/i,
    off: ['en:energy-drinks', 'en:sports-drinks', 'en:isotonic-drinks'],
  },
  {
    name: 'Beer and liquor',
    aliases: ['beer', 'liquor', 'alak', 'alcohol', 'wine'],
    brands: /(?<![a-z0-9])(?:red horse|san mig(?:uel)? (?:light|ligth|pale|flavou?red|apple|lychee|lemon|beer|cerveza|free|zero|strong ice)[\w]*|gold eagle|tanduay|ginebra|gsm|emperador|alfonso|fundador|matador|gran matador|the bar|empoy|novellino|san negra|san miguel premium|don papa|kulafu|smirnoff|mojito|heineken|corona|budweiser|jack daniel'?s?|johnnie walker|bacardi|absolut|don papa|jinro|chum churum|jose cuervo|carlo rossi|soju|lambanog|colt 45|cerveza negra)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:(?<!root )beer|gin|rum|brandy|whisk[e]?y|vodka|tequila|liqueur|(?<!cooking )wine|tuba|liquor|pilsen|pilsner|lager|cocktail (?!mix)\d+)(?![a-z0-9])/i,
    off: ['en:beers', 'en:alcoholic-beverages', 'en:wines'],
  },
  {
    name: 'Water',
    aliases: ['water', 'tubig'],
    brands: /(?<![a-z0-9])(?:wilkins|nature'?s? spring|absolute (?:water|pure|distilled|\d+\w*)|summit|hidden spring|viva water|refresh (?:water|mineral|purified)|evian|aquafina|magnolia pure water|le minerale|fiji)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:(?:mineral|purified|distilled|drinking|alkaline|spring|sparkling|ice) water|(?<!coconut )(?<!rose )(?<!micellar )water(?! crackers?)(?!melon)|tubig)(?![a-z0-9])/i,
    off: ['en:waters', 'en:mineral-waters', 'en:spring-waters'],
  },
  {
    name: 'Soft drinks',
    aliases: ['soft drink', 'soda'],
    brands: /(?<![a-z0-9])(?:coke|coca-? ?cola|pepsi|sprite|royal(?= |$)(?! creamy)|mountain dew|mt\.? dew|7-? ?up|rc cola|sarsi|mirinda|fanta|a&w|schweppes|pop cola|mug root|mentos mix soda|dr\.? pepper|zest-?o \w* ?(?:soda|calamansi soda))(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:soda(?! crackers?)|softdrinks?|soft drinks?|cola|root ?beer|sparkling (?!water)\w+|tonic water|ginger ale)(?![a-z0-9])/i,
    off: ['en:sodas', 'en:colas', 'en:carbonated-drinks'],
  },
  {
    name: 'Juice and tea',
    aliases: ['juice', 'tea', 'tsaa'],
    brands: /(?<![a-z0-9])(?:c2|zest-?o|big ?250|plus (?:juice|apple|orange|grape)|tang|nestea|smart ?c\+?|minute maid|sunkist|tropicana|four seasons|eight o'?clock|lipton|twinings|fit ?'?n ?'?right|del monte .*juices?|del monte (?:100|fit|pine\w* orange|four)|real leaf|sola|chia tea|arizona|calamansi juice|zesto|hi-? ?c|refresh juice|jungle juice|dole .*juice)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:(?:apple|mango|orange|calamansi|kalamansi|dalandan|lemon|guava|pineapple|grape|lychee|melon|yuzu)\b.*\d ?m?l|juices?|iced? ?tea|tea|(?:juice|fruit) drinks?|lemonade|salabat|buko drink|coconut water|powdered drink|drink mix|kombucha|nectar|concentrate|slush|cooler)(?![a-z0-9])/i,
    off: ['en:juices', 'en:iced-teas', 'en:teas', 'en:fruit-juices', 'en:fruit-based-beverages', 'en:juices-and-nectars', 'en:tea-based-beverages', 'en:plant-based-beverages'],
  },
  {
    name: 'Choco and cereal drinks',
    aliases: ['choco drink', 'chocolate drink', 'cereal drink'],
    brands: /(?<![a-z0-9])(?:milo(?! (?:cereal|breakfast|nuggets|bar|energy cubes))|energen|ovaltine(?! (?:rolls|malteez|cookies|biscuit|crunch))|chuckie|swiss miss|cobra choco drink|tableya|nesquik)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:choc(?:o|olate)?(?:late)? (?:malt|drink|milk drink|powder)|hot choc\w+|cocoa(?! butter)(?: powder)?|tablea|malt(?:ed)? (?:drink|powder|milk)|sikwate)(?![a-z0-9])/i,
    off: ['en:cocoa-and-chocolate-powders', 'en:chocolate-powders', 'en:instant-beverages'],
  },
  {
    name: 'Bread and cakes',
    aliases: ['bread', 'tinapay', 'cake'],
    brands: /(?<![a-z0-9])(?:fudgee barr?|fudgee bar|lemon square|inipit|whattatops|doowee|quake|gardenia(?! .*spread)|goldilocks(?! .*(?:polvoron\w?|cookies|biscuit))|marby (?!fish|squid\w*|shrimp|siopao)\w+|pinoy (?:tasty|pandesal)|dowee|topps|lava cake|cupp ?keyk|bar ?nuts cake|muffin mate|regent .*(?:choco|mochi|cake))(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:(?<!sky ?)bread(?! ?crumbs)(?!ing)|bread(?:s)|loaf(?! ?mold)|toast|pan ?de ?\w+|pandesal|monay|mamon|cakes?(?! mix)(?! flour)|cupcakes?|muffins?|brownies?|do(?:ugh)?nuts?|ensaymada|hopia|pastr(?:y|ies)|croissants?|buns?|pi[ay]ya|puto(?! .*mix)|siopao|bibingka|kakanin|tortillas?|pita|wraps?|cheesecake|taisan|bakery|bakeshop)(?![a-z0-9])/i,
    off: ['en:breads', 'en:cakes', 'en:biscuits-and-cakes-cakes', 'en:pastries', 'en:viennoiseries'],
  },
  {
    name: 'Biscuits and cookies',
    aliases: ['biscuit', 'biskwit', 'cookie', 'cracker'],
    brands: /(?<![a-z0-9])(?:sky ?flakes|fita|m\.y\. san|hansel|cream-? ?o|presto|magic flakes|bingo(?! (?:beef|corned|sardines|meat))|rebisco|extreme choco|frootees|bravo|combi|super stix|stick-?o|wafello|wafelo|cal cheese|richoco|richeese|nabati|butter coconut|oreo|fibisco|voice|bowl ?ing|marie|jacob'?s|loacker|pocky|yan ?yan|hello panda|superstix|waffle time|tim tam|chips ahoy|wafretz|croley|sunflower crackers|hi-?ro|dewberry|egg cracklets|breadstix|chips delight|kid-? ?o|knick knacks?|wafrets|glico|sunflower \d+\w*|bread ?pan(?!e)|monde (?!bread|white|wheat|fluffy|mamon|cheese bar)\w+|nissin (?:wafer|butter|stick|eggnog|monde))(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:biscuits?|cookies?|(?<!prawn )(?<!fish )(?<!shrimp )(?<!rice )crackers?|wafers?|wafel|barquillos|otap|rosquillos|lengua|broas|pretzels?|crinkles?|shortbread|digestive|biscocho|galletas|egg ?rolls|sandwich)(?![a-z0-9])/i,
    off: ['en:biscuits', 'en:crackers', 'en:cookies', 'en:wafers', 'en:biscuits-and-crackers', 'en:biscuits-and-cakes'],
  },
  {
    name: 'Noodles and pasta',
    aliases: ['noodle', 'pancit', 'pasta'],
    brands: /(?<![a-z0-9])(?:lucky ?me!?|lucky lm|payless|quick ?chow|ho-?mi|nissin (?:cup|ramen|yakisoba|instant|nc|noodles?|mini cup|seafood|bulalo|batchoy|beef|chicken|sotanghon|pasta express)|indomie|samyang|nongshim|shin ramyun|mi goreng|yakiudon|royal (?:creamy|pasta|spaghetti|macaroni)|white king .*spag\w+|el real|barilla|san remo)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:noodles?|pancit|canton|mami|bihon|sotanghon|vermicelli|misua|miswa|miki|lomi|batchoy|ramen|ramyu[nh]|udon|soba|yakisoba|spaghetti(?! sauce)|macaroni|pasta(?! sauce)|penne|fettuccine|linguine|lasagna|jjajang\w*|japchae)(?![a-z0-9])/i,
    off: ['en:noodles', 'en:instant-noodles', 'en:pastas'],
  },
  {
    name: 'Cereal and oats',
    aliases: ['cereal', 'oats'],
    brands: /(?<![a-z0-9])(?:quaker(?! .*(?:cookies|snack|bar))|koko krunch|honey stars|cornflakes|milo cereal|kellogg'?s|fitnesse|cheerios|corn pops|white king champ\S*|golden oats|nestl[eé] (?:cookie crisp|corn flakes|koko|honey))(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:oats?|oatmeal|cereals?|granola|muesli|corn ?flakes|champ-?o-?rado)(?![a-z0-9])/i,
    off: ['en:breakfast-cereals', 'en:oat-flakes', 'en:mueslis', 'en:breakfasts'],
  },
  {
    name: 'Snacks',
    aliases: ['snack', 'chichirya', 'sitsirya', 'chips', 'junk food'],
    brands: /(?<![a-z0-9])(?:piattos|nova|chippy|v-?cut|roller coaster|leslie'?s?|clover(?! honey)|cheezy|boy bawang|big brothers|ding dong|nagaraya|snacku|kirei|peewee|fishda|oishi(?! (?:smart|c2|choco\w*|wafer|tea))|marty'?s|oysterrific|mang juan|tortillos|mr\.? chips|cheez ?it|twisties|cheetos|doritos|ruffles|lay'?s|pringles|tostitos|chiz ?curls|cheese ring|kornets|growers|jbc|calbee|humpy dumpy|ridges|pillows|prawn crackers|patata|tomi|lala|sugo|happy peanuts|granny goose|w\.? ?l\.? foods|muncher|moby|alibaba|pic-? ?a|pop ?corn)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:potato (?:crisps?|fries|fingers|wedges|mojos)|chips(?! ahoy)|crisps|chichirya|kropek|(?:prawn|fish|shrimp|rice) crackers?|nuts?(?!ella)|peanuts?(?! butter)|cashews?|pistachios?|almonds?|mani|chicharr?on|cornicks?|corniks?|pop ?corn|puffs?|curls|cheese rings?|cracklings?|crunch(?:ies)?|seaweed(?! .*gulaman)|nori|trail mix|sunflower seeds|pumpkin seeds|protein bar|snacks?|dried (?:squid|mango\w*)|tempura|banana chips|pinipig)(?![a-z0-9])/i,
    off: ['en:chips-and-fries', 'en:crisps', 'en:nuts', 'en:salty-snacks', 'en:snacks', 'en:dried-fruits'],
  },
  {
    name: 'Chocolates',
    aliases: ['chocolates', 'tsokolate'],
    brands: /(?<![a-z0-9])(?:kinder|beng ?beng|cloud 9|cloud nine|choco mucho|nips|flat ?tops|curly tops|choc ?nut|hany|big ?bang|goya|kit ?kat|snickers|m&m'?s?|toblerone|ferrero|hershey'?s?(?! .*(?:syrup|spread|cocoa))|cadbury|twix|mars bar|lindt|maltesers?|meiji|auro|merci|kisses|nutella b-ready|reese'?s|ritter sport|whittaker'?s|serg'?s|milka|delfi)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:dark chocolate|milk chocolate|white chocolate|choco(?:late)? (?:bar|coated|coins?|balls?|pretzels?|almonds?)|chocolates?(?! (?:spread|syrup|chips?|cake|flavou?r|wafer|milk|ice))|tsokolate|truffles?|pralines?)(?![a-z0-9])/i,
    off: ['en:chocolates', 'en:chocolate-candies', 'en:milk-chocolates', 'en:dark-chocolates', 'en:bars-covered-with-chocolate'],
  },
  {
    name: 'Baking and cooking needs',
    aliases: ['baking', 'cooking needs'],
    brands: /(?<![a-z0-9])(?:crispy fry|goodnom|coco mama|maya (?!cash)|white king|mr\.? gulaman|ferna|calumet|angel (?:krem\w*|apc|all)|nestl[eé] (?:all purpose|cream|table cream)|alaska crema)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:bread ?crumbs|breading|breeding|flour|corn ?starch|baking (?:powder|soda)|yeast|gulaman|gelatin|agar\S*|hot ?cakes?|(?:hot)?cake mix|pancake mix|fresh gata|gata|coconut (?:milk|cream)|vanilla extract|food colou?r\w*|all.?purpose cream|whipping cream|sago|tapioca|kaong|nata de coco|macapuno|ube halaya|chocolate syrup|choco syrup|sprinkles|desiccated|panko|kremdensada|topping)(?![a-z0-9])/i,
    off: ['en:flours', 'en:baking-powders', 'en:coconut-milks', 'en:thickeners', 'en:creams', 'en:baking-decorations'],
  },
  {
    name: 'Cheese and spreads',
    aliases: ['cheese', 'spread', 'palaman'],
    brands: /(?<![a-z0-9])(?:eden|star margarine|cheez ?whiz|dari creme|nutella|lily'?s peanut|quickmelt|queso|bigtime cheese|skippy|jif)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:cheese(?! (?:cake|bread|ring|curls|bar|snack))|butter(?! ?(?:coconut|scotch|cookies|fingers|milk|toast|cream))|margarine|peanut butter|spreads?|(?:strawberry|pineapple|mango|grape|guava|coco|blueberry|orange|\w+) (?:jam|marmalade)|jams?|honey(?! (?:butter|mustard|garlic))|keso(?:ng)?|quezo|kesong puti|pat[eé])(?![a-z0-9])/i,
    off: ['en:cheeses', 'en:butters', 'en:margarines', 'en:spreads', 'en:jams', 'en:honeys', 'en:peanut-butters', 'en:sweet-spreads', 'en:fruit-preserves'],
  },
  {
    name: 'Milk',
    aliases: ['milk', 'gatas', 'dairy'],
    brands: /(?<![a-z0-9])(?:bear brand|alaska(?! .*(?:crema|condensed kream))|birch tree|nido|anchor|bonakid|bonamil|lactum|promil|enfa\w+|nestogen|nan|s-?26|pediasure|ensure|anlene|anmum|cowhead|yakult|dutch mill|bonn?a|vitamilk|jersey|angel (?:filled|evap\w*|cond\w*)|carnation|cow bell|cowbell|arla|selecta (?:fortified|moo)|growee|dutch lady|magnolia (?:fresh|chocolait|low fat|full cream|non\W?fat|nonfat)|del monte mr\.? milk|vitasoy|silk (?!noodle)\w+|birch|nestl[eé] (?:fresh|low fat|non fat|yogu?rt))(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:milk(?! ?(?:fish|choc))|gatas|yogh?urt|yakult|condensada|condensed|evaporada|evaporated|evap|kefir|probiotic|infant formula)(?![a-z0-9])/i,
    off: ['en:milks', 'en:dairies', 'en:milk-powders', 'en:condensed-milks', 'en:evaporated-milks', 'en:yogurts', 'en:fermented-milk-products', 'en:plant-based-milk-alternatives'],
  },
  {
    name: 'Sardines and tuna',
    aliases: ['sardin', 'tuna', 'canned fish'],
    brands: /(?<![a-z0-9])(?:ligo|mega (?:sardines|tuna|mackerel|fried|squid|premium|hot|spanish|afritada|tausi)|555(?! (?:beef|meat|corned|luncheon))|century(?! (?:vitamin|corned|egg|beef|chunky|quality))|young'?s town (?!corned|premium corned|beef)\w+|san marino|saba sardines|atami|mikado|king cup|mariko|hakone|blue bay|lucky 7 sardines|family'?s budget|master sardines|fresca|unipak|rose bowl|ocean'?s)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:sardines?|sardinas|tuna|mackerel|bangus(?! belly)|salmon|squid in|tuyo|milkfish|daing|dilis|anchov(?:y|ies)|tamban|galunggong)(?![a-z0-9])/i,
    off: ['en:sardines', 'en:tunas', 'en:canned-fishes', 'en:canned-tunas', 'en:canned-sardines', 'en:mackerels', 'en:canned-seafoods'],
  },
  {
    name: 'Canned meat',
    aliases: ['canned meat', 'corned'],
    brands: /(?<![a-z0-9])(?:argentina|reno|delimondo|spam|cdo (?:beef loaf|meat ?loaf|karne|chinese|luncheon|liver|corned|premium corned)|purefoods (?:corned|beef loaf|chinese|luncheon|liver|chunkee|vienna|meat ?loaf|sizzling|spaghetti|chicken (?:sisig|binakol|vienna))|highlands|star corned|bingo (?:beef|corned|meat)|winner|el rancho|libby'?s|maling|555 (?:beef|meat|corned|luncheon)|holiday (?:luncheon|corned|beef loaf|meat)|philips|swift)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:corned (?:beef|chicken|pork|carabeef)|carne norte|karne norte|meat ?loaf|beef loaf|luncheon meat|vienna|liver spread|potted meat|lechon paksiw)(?![a-z0-9])/i,
    off: ['en:canned-meats', 'en:corned-beef', 'en:luncheon-meats'],
  },
  {
    name: 'Seasonings and mixes',
    aliases: ['seasoning', 'pampalasa', 'spice'],
    brands: /(?<![a-z0-9])(?:magic sarap|ajinomoto|aji-?no-?moto|aji-ginisa|aji \w+|knorr(?! .*(?:mayo|soup|liquid seasoning))|mama sita(?!'?s? (?:oyster|vinegar|soy|suka))(?:'?s)?|mccormick|sarsaya|maggi(?! savor)|del monte quick|vetsin)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:seasonings?|sinigang|sampalok mix|tamarind mix|ginisa|adobo mix|\w+ mix|bouillon|broth|cubes?|msg|(?:black |white )?pepper(?!mint)(?! sauce)|paminta|curry|paprika|turmeric|cinnamon|oregano|basil|rosemary|bay lea(?:f|ves)|laurel|(?:garlic|onion|chil[il]i?) powder|atsuete|gravy|marinade|soup|chilli flakes|spices?|herbs?|rub)(?![a-z0-9])/i,
    off: ['en:seasonings', 'en:spices', 'en:bouillon-cubes', 'en:broths', 'en:condiments-seasonings', 'en:soups', 'en:meal-kits', 'en:peppers'],
  },
  {
    name: 'Cooking oil',
    aliases: ['oil', 'mantika'],
    brands: /(?<![a-z0-9])(?:minola|baguio(?! .*(?:beans|jam))|golden fiesta|spring cooking|jolly (?:claro|canola|heart|vegetable|olive|coconut)\w*|dona elena .*oil)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:cooking oil|mantika|(?:palm|canola|vegetable|coconut|corn|olive|soya|soybean|sunflower|sesame|avocado|grapeseed) oil|oil \d+\S*|lard)(?![a-z0-9])/i,
    off: ['en:vegetable-oils', 'en:olive-oils', 'en:fats', 'en:vegetable-fats'],
  },
  {
    name: 'Condiments',
    aliases: ['condiment', 'sauce', 'sawsawan'],
    brands: /(?<![a-z0-9])(?:datu puti|silver swan|ss (?:soy|suka\S*|sukang)|marca pi[nñ]a|ufc(?! .*soup)|mang tomas|jufran|papa (?:banana|ketchup|catsup|sweet|chili)|lorins?|nelicom|lady'?s choice(?! .*peanut)|mama sita'?s? (?:oyster|vinegar|soy|suka)|maggi savor|kikkoman|lee kum kee|best foods|heinz|hunt'?s(?! .*(?:beans|pork))|tabasco|mother'?s best|(?:del ?monte|dm) (?:.*(?:ts|sweet blend|ketchup|sauce|filipino|sweet style|paste|carbonara|spaghetti))|barrio fiesta|rufina|clara ole(?! .*(?:jam|syrup))|sriracha|knorr liquid seasoning)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:soy ?sauce|toyo|vinegar|suka|sukang|patis|fish sauce|sauces?|ketchup|catsup|mayo(?:nnaise)?|mustard|dressing|bagoong|ginamos|alamang|shrimp paste|sarsa|tomato paste|relish|pickles?|atsara|achara|chil[il]i? (?:garlic|oil)|sambal|gochujang|vinaigrette|miso|taus[iy]|burong|taho|dip)(?![a-z0-9])/i,
    off: ['en:condiments', 'en:sauces', 'en:vinegars', 'en:soy-sauces', 'en:fish-sauces', 'en:ketchup', 'en:mayonnaises', 'en:tomato-sauces', 'en:salad-dressings', 'en:pickles'],
  },
  {
    name: 'Sugar and salt',
    aliases: ['sugar', 'salt', 'asukal', 'asin'],
    brands: /(?<![a-z0-9])(?:lasap|fidel|equal|splenda)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:sugar(?! ?free)|asukal|muscovado|(?:rock|iodi[sz]ed|sea|table|himalayan|pink) salt|asin|salt(?!ed)|sweetener|stevia)(?![a-z0-9])/i,
    off: ['en:sugars', 'en:salts', 'en:sweeteners'],
  },
  {
    name: 'Other canned goods',
    aliases: ['canned', 'can goods', 'de lata', 'delata'],
    brands: /(?<![a-z0-9])(?:jolly .*(?:corn(?! oil)|mushrooms?|peas|beans|cocktail|lychees?|pineapple|peach\w*|kernels?)|del monte (?:.*(?:tidbits|chunks|chucks|slices|sliced|crushed|cocktail|corn|mushroom|peas|beans|pineapple|can))|ram .*(?:beans|garbanzos|corn|mushrooms?|peas|cocktail|pineapple)|mega prime)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:fruit cocktail|(?:sweet|baby|cream|creamed|whole kernel) corn|cream style|whole kernel|mushrooms?|green peas|chick ?peas|garbanzos?|(?:baked|red|kidney|white|black|refried) beans|pork (?:and|&|n) beans|pineapple \w+|peach(?:es)? (?:halves|slices|in)|lychees? in|olives?|canned)(?![a-z0-9])/i,
    off: ['en:canned-foods', 'en:canned-fruits', 'en:canned-vegetables', 'en:canned-legumes', 'en:canned-mushrooms'],
  },
  {
    name: 'Eggs',
    aliases: ['egg', 'itlog'],
    words: /(?<![a-z0-9])(?:eggs?(?!nog)(?! ?rolls?)|itlog|balut|penoy)(?![a-z0-9])/i,
    off: ['en:eggs'],
  },
  {
    name: 'Rice and grains',
    aliases: ['rice', 'bigas', 'grain'],
    words: /(?<![a-z0-9])(?:rice|bigas|malagkit|adlai|quinoa|(?:corn )?grits|monggo|mung(?:go)?|munggo|lentils|chia|flax ?seeds?|barley|beans)(?![a-z0-9])/i,
    off: ['en:rices', 'en:cereal-grains', 'en:legumes', 'en:seeds'],
  },
  {
    name: 'Frozen and meat',
    aliases: ['frozen', 'meat', 'karne'],
    brands: /(?<![a-z0-9])(?:tender ?'?n?'? ?juicy|tenderjuicy|mekeni|pampanga'?s|bounty fresh|magnolia chicken|virginia (?!sardines)\w+|tapa king|frabelle|idol|purefoods|cdo|swift mighty)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:hot ?dogs?|longgani[sz]a|longani[sz]a|tocino|tapa|nuggets?|bacon|ham|siomai|gyoza|dumplings?|(?:fish|squid|squide|chicken|crab|lobster|meat|beef) ?balls?|kikiam|chorizo|sausages?|burgers?|patt(?:y|ies)|lumpia|tofu|chicken|manok|pork|baboy|beef|baka|sisig|lechon|embutido|fish fillets?|bangus belly|shrimps?|frozen|karne|kimchi)(?![a-z0-9])/i,
    off: ['en:meats', 'en:frozen-foods', 'en:sausages', 'en:seafood', 'en:prepared-meats', 'en:meats-and-their-products', 'en:fishes'],
  },
  {
    name: 'Fruits and vegetables',
    aliases: ['fruit', 'vegetable', 'gulay', 'prutas'],
    words: /(?<![a-z0-9])(?:garlic|bawang|onions?|sibuyas|ginger|luya|kamatis|tomato(?:es)?|patatas|potato(?:es)?|cabbage|repolyo|carrots?|kalabasa|sitaw|kangkong|banana(?:s)?|saging|mangoe?s?|apples?|oranges?|calamansi|kalamansi|raisins|dates|avocado|lettuce|gulay)(?![a-z0-9])/i,
    off: ['en:fruits', 'en:vegetables', 'en:fresh-foods'],
  },
  {
    name: 'Household',
    aliases: ['household', 'home', 'gamit'],
    brands: /(?<![a-z0-9])(?:eveready|energizer|mighty bond|firefly|omni|glad cling|liwanag)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:batter(?:y|ies)|candles?|kandila|matches|posporo|lighters?|bulbs?|charcoal|uling|kerosene|butane|rubber bands?|safety pins?|sewing \w+|needles?|thread|super glue|slippers|tsinelas|paper plates?|(?:plastic|styro|paper) (?:cups?|spoons?|forks?|bags?|labo)|ice bags?|straws?|toothpicks?|foil|barbecue sticks?|umbrella|padlock)(?![a-z0-9])/i,
    off: ['en:batteries', 'en:candles'],
  },
  {
    name: 'School and office supplies',
    aliases: ['school', 'office', 'supplies'],
    words: /(?<![a-z0-9])(?:notebooks?|ball ?pens?|pens?|pencils?|(?:pad|bond|colored|manila) papers?|crayons?|erasers?|sharpener|glue|scotch tape|tape|folders?|envelopes?|cartolina|scissors|ruler|marker)(?![a-z0-9])/i,
  },
  {
    name: 'Pet food',
    aliases: ['pet', 'dog', 'cat food'],
    brands: /(?<![a-z0-9])(?:pedigree|whiskas|aozi|top breed|vitality dog|princess cat|powercat|cuties catz|b-?meg)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:(?:dog|cat|bird|pet) (?:food|seed|litter|treats?|soap)|chicken feeds|special cat)(?![a-z0-9])/i,
    off: ['en:pet-food', 'en:dog-food', 'en:cat-food'],
  },
  {
    name: 'Load and services',
    aliases: ['load', 'services'],
    brands: /(?<![a-z0-9])(?:gcash|maya cash)(?![a-z0-9])/i,
    words: /(?<![a-z0-9])(?:load|cash (?:in|out)|charging|printing|photocopy|prepaid)(?![a-z0-9])/i,
  },
];

/** Every category ShopLi can suggest, A to Z. */
export const SUGGESTED_CATEGORIES = RULES.map((rule) => rule.name).sort((a, b) => a.localeCompare(b));

/** The shorter list ShopLi used before December 2026. Products still in one of these may have a better place now. */
const OLD_CATEGORIES = new Set([
  'cigarettes', 'coffee', 'milk', 'noodles', 'canned goods', 'condiments', 'laundry and cleaning', 'toiletries', 'drinks',
  'candies and chocolates', 'bread and biscuits', 'snacks', 'rice and grains', 'eggs', 'frozen and meat',
  'school and office supplies', 'load and services',
]);
export const isOldCategory = (name: string) => OLD_CATEGORIES.has(name.trim().toLowerCase());

/**
 * Picks a category for a product. Returns your store's own category name when one already means the same thing,
 * otherwise the default name. Returns null when nothing matches (leave it for you to fill in).
 */
export function guessCategory(
  productName: string,
  existingCategories: string[],
  offTags: string[] = [],
): string | null {
  // The color of the pack says nothing: "V-Cut (orange)" is not a fruit
  const name = productName.trim().replace(/’/g, "'").replace(/\((?:red|blue|green|yellow|orange|white|black|brown|pink|purple|violet|gold|silver)\)/gi, '');
  const tags = new Set(offTags.map((t) => t.toLowerCase()));
  const rule =
    RULES.find((r) => r.brands?.test(name)) ??
    RULES.find((r) => r.words?.test(name)) ??
    RULES.find((r) => r.off?.some((t) => tags.has(t)));
  return rule ? storeCategory(rule.name, existingCategories) : null;
}

/** Your store's own category that means the same as `name` ("Kape" for "Coffee"), or `name` itself. */
export function storeCategory(name: string, existingCategories: string[]): string {
  const wanted = name.toLowerCase();
  const same = existingCategories.find((c) => c.trim().toLowerCase() === wanted);
  if (same) return same;
  const aliases = RULES.find((r) => r.name.toLowerCase() === wanted)?.aliases ?? [];
  // A name ShopLi made itself has its own meaning: "Ice cream and ice" is not somebody's word for "Cream".
  const own = existingCategories.filter((c) => !isOldCategory(c) && !RULES.some((r) => r.name.toLowerCase() === c.trim().toLowerCase()));
  return own.find((c) => aliases.some((a) => c.toLowerCase().includes(a))) ?? name;
}
