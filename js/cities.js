// Ortsnamen für die Flugdaten. Gleicher Name im gleichen Land heißt: gleiche Stadt.
// Die Quelle nennt manche Orte nach dem Vorort oder uneinheitlich. Links ihr Name, rechts der übliche englische.
const CLEAN = {
  BE: 'Charleroi=Brussels', BR: 'Sao Paulo=São Paulo,Rio De Janeiro=Rio de Janeiro', CH: 'Mulhouse, France/Basel=Basel,Berne=Bern', CO: 'Bogota=Bogotá',
  DE: 'Dusseldorf=Düsseldorf,Hahn=Frankfurt-Hahn,Karlsruhe/Baden-Baden=Karlsruhe,Muenster=Münster,Saarbruecken=Saarbrücken',
  ES: 'Palma De Mallorca=Palma de Mallorca,Puerto del Rosario=Fuerteventura,Las Palmas=Gran Canaria,Santiago De Compostela=Santiago de Compostela,Sevilla=Seville',
  FR: 'Basel, Switzerland/Mulhouse=Basel', GB: 'Leicestershire=East Midlands,Southend=London', GR: 'Kerkyra=Corfu,Thira=Santorini,Zakinthos=Zakynthos,Kefallinia=Kefalonia',
  ID: 'Kuala Namu=Medan,Denpasar=Bali (Denpasar),Denpasar-Bali Island=Bali (Denpasar),Ujung Pandang=Makassar', IL: 'Tel Aviv-Yafo=Tel Aviv', IR: 'Mashad=Mashhad',
  KW: 'Kuwait=Kuwait City', LY: 'Mitiga, Tripoli=Tripoli', MA: 'Marrakesh=Marrakech', MO: 'Macau=Macao', MV: 'Male=Malé', MX: 'San Jose Cabo=Los Cabos', NO: 'Tromso=Tromsø',
  PL: 'Modlin=Warsaw', PT: 'Funchal=Madeira (Funchal),Ponta Delgada (Azores)=Azores (Ponta Delgada)', RU: 'St Petersburg=Saint Petersburg,Adler/Sochi=Sochi',
  SA: 'Madinah=Medina', TZ: 'Dar Es Salaam=Dar es Salaam', US: 'Dulles=Washington',
};
// Nur für die Suche: deutsche Schreibweisen zu den englischen Namen
const GERMAN = {
  AM: 'Yerevan=Eriwan', AT: 'Vienna=Wien', BE: 'Brussels=Brüssel,Antwerp=Antwerpen,Liege=Lüttich', CH: 'Geneva=Genf', CN: 'Beijing=Peking', CU: 'Havana=Havanna', CY: 'Larnaca=Larnaka',
  CZ: 'Prague=Prag', DE: 'Munich=München,Cologne=Köln,Nuremberg=Nürnberg,Hanover=Hannover', DK: 'Copenhagen=Kopenhagen', DZ: 'Algiers=Algier', EG: 'Cairo=Kairo,Sharm el Sheikh=Scharm el-Scheich',
  ES: 'Seville=Sevilla,Tenerife=Teneriffa', ET: 'Addis Ababa=Addis Abeba', FR: 'Nice=Nizza,Strasbourg=Straßburg', GE: 'Tbilisi=Tiflis', GR: 'Athens=Athen,Corfu=Korfu,Rhodes=Rhodos,Santorini=Santorin',
  GT: 'Guatemala City=Guatemala-Stadt', HK: 'Hong Kong=Hongkong', IQ: 'Baghdad=Bagdad', IR: 'Tehran=Teheran,Mashhad=Maschhad',
  IN: 'Delhi=Neu-Delhi,Kolkata=Kalkutta', IT: 'Rome=Rom,Milan=Mailand,Venice=Venedig,Florence=Florenz,Naples=Neapel,Genoa=Genua,Bolzano=Bozen', JP: 'Tokyo=Tokio', KG: 'Bishkek=Bischkek', KW: 'Kuwait City=Kuwait-Stadt', LU: 'Luxembourg=Luxemburg',
  LY: 'Tripoli=Tripolis', MA: 'Marrakech=Marrakesch,Tangier=Tanger', MM: 'Yangon=Rangun', MX: 'Mexico City=Mexiko-Stadt', NL: 'The Hague=Den Haag', OM: 'Muscat=Maskat', PA: 'Panama City=Panama-Stadt',
  PL: 'Warsaw=Warschau,Krakow=Krakau,Wroclaw=Breslau,Gdansk=Danzig,Poznan=Posen,Katowice=Kattowitz', PT: 'Lisbon=Lissabon,Azores (Ponta Delgada)=Azoren (Ponta Delgada)', RO: 'Bucharest=Bukarest', RS: 'Belgrade=Belgrad',
  RU: 'Yekaterinburg=Jekaterinburg,Vladivostok=Wladiwostok,Moscow=Moskau,Saint Petersburg=Sankt Petersburg,Sochi=Sotschi', SD: 'Khartoum=Khartum', SA: 'Riyadh=Riad,Jeddah=Dschidda', SE: 'Gothenburg=Göteborg', SG: 'Singapore=Singapur',
  SY: 'Damascus=Damaskus', TJ: 'Dushanbe=Duschanbe', TW: 'Taipei=Taipeh', TZ: 'Dar es Salaam=Daressalam,Zanzibar=Sansibar', UZ: 'Tashkent=Taschkent', VN: 'Ho Chi Minh City=Ho-Chi-Minh-Stadt', ZA: 'Cape Town=Kapstadt',
};
// Namen der Quelle enthalten manchmal selbst ein Komma, daher kein einfaches split(',')
const table = (names) => new Map(Object.entries(names).flatMap(([a2, list]) => [...list.matchAll(/(.+?)=([^,]+)(?:,|$)/g)].map(([, from, to]) => [`${a2}:${from}`, to])));
const clean = table(CLEAN), german = table(GERMAN);
export const cityName = (name, a2) => clean.get(`${a2}:${name}`) ?? name;
export const germanName = (name, a2) => german.get(`${a2}:${name}`) ?? name;
