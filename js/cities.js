// Deutsche Städtenamen für die Flugdaten. Gleicher Name im gleichen Land heißt: gleiche Stadt.
const NAMES = {
  AT: 'Vienna=Wien', BE: 'Brussels=Brüssel,Charleroi=Brüssel,Antwerp=Antwerpen,Liege=Lüttich',
  CH: 'Zurich=Zürich,Geneva=Genf,Mulhouse, France/Basel=Basel', FR: 'Nice=Nizza,Strasbourg=Straßburg,Basel, Switzerland/Mulhouse=Basel', CN: 'Beijing=Peking',
  CU: 'Havana=Havanna', CY: 'Larnaca=Larnaka', CZ: 'Prague=Prag', DE: 'Munich=München,Cologne=Köln,Dusseldorf=Düsseldorf,Nuremberg=Nürnberg,Hanover=Hannover,Hahn=Frankfurt-Hahn,Karlsruhe/Baden-Baden=Karlsruhe,Muenster=Münster,Saarbruecken=Saarbrücken',
  DK: 'Copenhagen=Kopenhagen', DZ: 'Algiers=Algier', EG: 'Cairo=Kairo,Sharm el Sheikh=Scharm el-Scheich', ES: 'Malaga=Málaga,Seville=Sevilla,Palma De Mallorca=Palma de Mallorca,Tenerife=Teneriffa,Puerto del Rosario=Fuerteventura,Las Palmas=Gran Canaria,Santiago De Compostela=Santiago de Compostela',
  ET: 'Addis Ababa=Addis Abeba', GB: 'Leicestershire=East Midlands,Southend=London', GE: 'Tbilisi=Tiflis', GR: 'Kerkyra=Korfu,Athens=Athen,Corfu=Korfu,Rhodes=Rhodos,Thira=Santorin,Zakinthos=Zakynthos,Kefallinia=Kefalonia',
  ID: 'Kuala Namu=Medan,Denpasar=Bali (Denpasar),Denpasar-Bali Island=Bali (Denpasar),Ujung Pandang=Makassar', IL: 'Tel Aviv-Yafo=Tel Aviv', IQ: 'Baghdad=Bagdad', IR: 'Tehran=Teheran,Mashad=Maschhad',
  IT: 'Rome=Rom,Milan=Mailand,Venice=Venedig,Florence=Florenz,Naples=Neapel,Genoa=Genua,Bolzano=Bozen', JP: 'Tokyo=Tokio',
  KW: 'Kuwait City=Kuwait-Stadt,Kuwait=Kuwait-Stadt', LU: 'Luxembourg=Luxemburg', LY: 'Mitiga, Tripoli=Tripolis,Tripoli=Tripolis', MA: 'Marrakesh=Marrakesch,Marrakech=Marrakesch,Tangier=Tanger',
  MV: 'Male=Malé', MX: 'Cancun=Cancún,Mexico City=Mexiko-Stadt,San Jose Cabo=Los Cabos', NL: 'The Hague=Den Haag', PA: 'Panama City=Panama-Stadt', PL: 'Warsaw=Warschau,Modlin=Warschau,Krakow=Krakau,Wroclaw=Breslau,Gdansk=Danzig,Poznan=Posen,Katowice=Kattowitz',
  PT: 'Lisbon=Lissabon,Funchal=Madeira (Funchal),Ponta Delgada (Azores)=Azoren (Ponta Delgada)', RO: 'Bucharest=Bukarest', RS: 'Belgrade=Belgrad', RU: 'Yekaterinburg=Jekaterinburg,Vladivostok=Wladiwostok,Moscow=Moskau,Saint Petersburg=Sankt Petersburg,St Petersburg=Sankt Petersburg,Adler/Sochi=Sotschi',
  SA: 'Riyadh=Riad,Jeddah=Dschidda,Madinah=Medina', SE: 'Gothenburg=Göteborg', SG: 'Singapore=Singapur', SY: 'Damascus=Damaskus', TW: 'Taipei=Taipeh', US: 'Dulles=Washington',
  UZ: 'Tashkent=Taschkent', VN: 'Ho Chi Minh City=Ho-Chi-Minh-Stadt', GT: 'Guatemala City=Guatemala-Stadt',
  AM: 'Yerevan=Eriwan', BR: 'Sao Paulo=São Paulo,Rio De Janeiro=Rio de Janeiro', CO: 'Bogota=Bogotá', HK: 'Hong Kong=Hongkong', KG: 'Bishkek=Bischkek', NO: 'Tromso=Tromsø', OM: 'Muscat=Maskat',
  TJ: 'Dushanbe=Duschanbe', TZ: 'Dar Es Salaam=Daressalam,Zanzibar=Sansibar', ZA: 'Cape Town=Kapstadt',
};
// Englische Namen enthalten manchmal selbst ein Komma, daher kein einfaches split(',')
const TABLE = {};
for (const [a2, list] of Object.entries(NAMES)) {
  for (const [, en, de] of list.matchAll(/(.+?)=([^,]+)(?:,|$)/g)) TABLE[`${a2}:${en}`] = de;
}
export const germanCity = (name, a2) => TABLE[`${a2}:${name}`] ?? name;
