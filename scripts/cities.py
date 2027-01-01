"""How each real city is made: what it is called, how wide and how steep its streets may be, what its houses look like
and which places get a name, a model of their own (src/world/landmarks.js) or both. Used by make-city.py.

look(tags, height, ground area, outline, number, width of the widest street close by) -> wall (0 to 3), roof
Roofs: 0 flat, 1 a point, 2 a dome, 3 steep slates with a flat top (mansard), 4 a ridge (gable)."""
import math
ROOFS = {'pyramidal': 1, 'dome': 2, 'round': 2, 'onion': 2, 'hipped': 3, 'mansard': 3, 'gabled': 4, 'gambrel': 4}
def year(t, number): return number({'y': t.get('start_date', '')[:4]}, 'y', 0) or 0
def some(r, n): return int(abs(r[0][0]) * 7 + abs(r[0][1]) * 3) % n

# walls in Paris: 0 cut stone with balconies, 1 plain render, 2 glass, 3 monuments
def paris(t, h, area, r, number, wide):
    roof = ROOFS.get(t.get('roof:shape')); grand = t.get('building') in ('church', 'cathedral', 'palace', 'museum', 'public', 'government') or 'historic' in t or t.get('tourism') == 'museum'
    if t.get('building:material') == 'glass' or (h > 45 and year(t, number) > 1955) or h > 70: return 2, roof or 0
    if grand: return 3, roof if roof is not None else (3 if 9 < h < 40 and area > 90 else 0)
    old = h > 11 and h < 32 and area > 45
    return (0 if old and (wide >= 9 or some(r, 3)) else 1), roof if roof is not None else (3 if old and some(r, 9) else 0)

# walls in San Francisco: 0 painted wood with bay windows, 1 stucco, 2 glass, 3 brick and offices
def sanfrancisco(t, h, area, r, number, wide):
    roof = ROOFS.get(t.get('roof:shape'), 0); home = t.get('building') in ('house', 'residential', 'apartments', 'terrace') or area < 330
    if t.get('building:material') == 'glass' or h > 62: return 2, roof
    if home and h < 17: k = some(r, 5); return (0 if k < 4 else 1), roof or (4 if k < 2 else 0)
    return (3 if some(r, 3) else 1), roof
# walls in Amsterdam: 0 brick with white window frames, 1 painted or tarred, 2 glass, 3 stone and public buildings
def amsterdam(t, h, area, r, number, wide):
    roof = ROOFS.get(t.get('roof:shape')); y = year(t, number)
    if t.get('building') in ('church', 'public', 'museum', 'government', 'train_station', 'palace') or area > 2500: return (2 if y > 1970 and h > 18 else 3), roof if roof is not None else (3 if y < 1930 else 0)
    if y > 1965 and h > 24: return 2, 0
    old = y < 1945; return (1 if old and some(r, 3) == 0 else 0), roof if roof is not None else ((4 if area < 260 else 3) if old and h > 6 else 0)
# walls in Tokyo: 0 tiled flats with balconies, 1 narrow office blocks with signs, 2 glass, 3 brick and temples
def tokyo(t, h, area, r, number, wide):
    roof = ROOFS.get(t.get('roof:shape')); y = year(t, number); c = t.get('building:colour', '')
    if t.get('building') in ('temple', 'shrine'): return 3, 3
    if 0 < y < 1935 or t.get('building:material') == 'brick': return 3, roof or 0
    if h > 45 or (h > 30 and some(r, 3) == 0): return 2, roof if roof in (1, 2) else 0
    return (1 if wide >= 11 or some(r, 2) else 0), roof if roof in (1, 2, 3) else 0

CITIES = {
    'paris': dict(name='Paris', style='paris', centre=(48.8656, 2.3212), smooth=45.0, pave=3.0, least=6, drive=7, usual=lambda a, r: 17 if a > 60 else 6, most=400000, seen=95, water=26.4, floor=22, trees=45,
        wide={'primary': 15, 'secondary': 12, 'tertiary': 10, 'residential': 7, 'unclassified': 7, 'living_street': 6},
        drives={'Route des Tribunes', 'Allée de Longchamp', 'Allée de la Reine Marguerite', 'Route de Sèvres à Neuilly', 'Chemin de Ceinture du Lac Inférieur'}, without=('Boulevard Périphérique', 'Boulevard Périphérique Intérieur', 'Boulevard Périphérique Extérieur'), woods=('Bois de Boulogne',),
        places={'Tour Eiffel': 'Tour Eiffel', 'Arc de Triomphe': 'Arc de Triomphe', 'Pyramide du Louvre': 'Louvre', 'Cathédrale Notre-Dame de Paris': 'Notre-Dame', 'Basilique du Sacré-Cœur': 'Sacré-Cœur', 'Palais Garnier': 'Opéra Garnier', 'Grand Palais': 'Grand Palais', "Musée d'Orsay": 'Musée d’Orsay', 'Hôtel des Invalides': 'Invalides', 'Centre Georges Pompidou': 'Centre Pompidou', 'Palais de Chaillot': 'Trocadéro', 'Place Vendôme': 'Place Vendôme', 'Hôtel de ville': 'Hôtel de Ville', 'Moulin de la Galette': 'Moulin de la Galette'},
        spots=[('Moulin Rouge', 48.88410, 2.33235), ('Place de la Concorde', 48.86560, 2.32130), ('Place du Tertre', 48.88650, 2.34080), ('Pont Alexandre III', 48.86390, 2.31350), ('Grande Cascade', 48.86330, 2.24010), ('Longchamp', 48.85830, 2.23350)],
        sights=[('eiffel', 48.85826, 2.29450, 48.86190, 2.28880, 72), ('arc', 48.87379, 2.29503, 48.86560, 2.32120, 34), ('pyramid', 48.86103, 2.33584, 48.86170, 2.33290, 20), ('sacrecoeur', 48.88672, 2.34305, 48.88450, 2.34330, 48),
                ('notredame', 48.85296, 2.34990, 48.85345, 2.34800, 62), ('moulin', 48.88413, 2.33224, 48.88370, 2.33260, 11), ('obelisk', 48.86547, 2.32113, 48.86900, 2.32350, 6)], look=paris),

    'sanfrancisco': dict(name='San Francisco', style='sanfrancisco', centre=(37.7955, -122.4180), smooth=9.0, pave=3.2, least=7, drive=8, usual=lambda a, r: 9 if a > 30 else 4, seen=75, floor=0, trees=45, bridges=True, most=90000,
        streets=('trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street'), wide={'trunk': 15, 'primary': 14, 'secondary': 13, 'tertiary': 11, 'residential': 9, 'unclassified': 9}, without=('Presidio Parkway', 'Veterans Boulevard', 'Park Presidio Bypass Drive', 'Golden Gate Bridge', 'Redwood Highway', 'Merchant Road'), woods=('Presidio of San Francisco',),
        extra=[('Golden Gate Bridge', {'lanes': '4', 'highway': 'primary'}, [('join', 37.8068, -122.4747), (37.80773, -122.47626, 62)]),
               ('Golden Gate Bridge', {'lanes': '4', 'highway': 'primary', 'bridge': 'yes'}, [('join', 37.80773, -122.47626), (37.80808, -122.47652, 64), (37.80966, -122.47738, 67), (37.81758, -122.47831, 69), (37.82550, -122.47924, 67), (37.82740, -122.47945, 65)]),
               ('Vista Point', {'lanes': '2'}, [('join', 37.82740, -122.47945), (37.82855, -122.47958, 64), (37.83000, -122.47950, 63), (37.83120, -122.47890, 62), (37.83215, -122.47925, 62), (37.83190, -122.48030, 63), (37.83060, -122.48050, 64), (37.82930, -122.48000, 64), ('same', 1)])],
        places={'Coit Tower': 'Coit Tower', 'Transamerica Pyramid': 'Transamerica Pyramid', 'Palace of Fine Arts': 'Palace of Fine Arts', 'San Francisco Ferry Building': 'Ferry Building', 'Painted Ladies': 'Painted Ladies', 'Ghirardelli Square': 'Ghirardelli Square', 'Pier 39': 'Pier 39', 'Dragon Gate': 'Dragon Gate', "Fisherman's Wharf": 'Fisherman’s Wharf', 'Cable Car Powerhouse and Barn': 'Cable Car Barn'},
        spots=[('Golden Gate Bridge', 37.81960, -122.47850), ('Vista Point', 37.83200, -122.47960), ('Lombard Street', 37.80210, -122.41880), ('Twin Peaks', 37.75280, -122.44740), ('Crissy Field', 37.80430, -122.46500), ('Castro', 37.76210, -122.43500)],
        sights=[('goldengate', 37.81983, -122.47858, 37.82568, -122.47926, 0), ('transamerica', 37.79517, -122.40279, 37.79600, -122.40279, 34), ('coit', 37.80238, -122.40583, 37.80150, -122.40583, 15), ('palace', 37.80292, -122.44839, 37.80270, -122.44700, 45), ('ferry', 37.79554, -122.39343, 37.79500, -122.39430, 0), ('sutro', 37.75524, -122.45290, 37.75400, -122.45290, 60), ('alcatraz', 37.82670, -122.42300, 37.82000, -122.42000, 300)], look=sanfrancisco),
    'amsterdam': dict(name='Amsterdam', style='amsterdam', centre=(52.3702, 4.8952), flat=1.2, water=-0.5, hump=0.9, bit=5, smooth=90.0, pave=2.2, least=5, drive=6, usual=lambda a, r: 12 if a > 130 else 5, seen=80, trees=45, most=120000,
        streets=('primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street'), wide={'primary': 12, 'secondary': 10, 'tertiary': 8, 'residential': 6, 'unclassified': 6, 'living_street': 5}, without=('IJtunnel',), extra=[('Magere Brug', {'lanes': '1', 'bridge': 'yes'}, [('join', 52.36372, 4.90175), (52.36362, 4.90241), ('join', 52.36350, 4.90312)])],
        places={'Anne Frank Huis': 'Anne Frank Huis', 'Koninklijk Paleis': 'Koninklijk Paleis', 'Rijksmuseum': 'Rijksmuseum', 'Magere Brug': 'Magere Brug', 'Bloemenmarkt': 'Bloemenmarkt', 'Oude Kerk': 'Oude Kerk', 'Montelbaanstoren': 'Montelbaanstoren', 'Munttoren': 'Munttoren', 'NEMO Science Museum': 'NEMO', 'Het Scheepvaartmuseum': 'Scheepvaartmuseum', 'Leidseplein': 'Leidseplein', 'Rembrandthuis': 'Rembrandthuis', 'Hortus Botanicus': 'Hortus Botanicus', 'Egelantiersgracht': 'Jordaan', 'Heineken Experience': 'Oude brouwerij'},
        spots=[('Westerkerk', 52.37453, 4.88405), ('De Gooyer', 52.36667, 4.92600), ('Centraal Station', 52.37830, 4.89980), ('Vondelpark', 52.36050, 4.87900)],
        sights=[('westertoren', 52.37448, 4.88370, 52.37448, 4.88200, 0), ('windmill', 52.36667, 4.92645, 52.36560, 4.92560, 12), ('drawbridge', 52.36362, 4.90241, 52.36362, 4.90350, 0), ('nothing', 52.36655, 4.92535, 52.3, 4.9, 30)], look=amsterdam),
    'tokyo': dict(name='Tokyo', style='tokyo', centre=(35.6790, 139.7580), smooth=40.0, pave=3.0, least=6, drive=7, english=True, decks=True, usual=lambda a, r: min(95, (7 if a < 70 else 14 if a < 160 else 24 if a < 500 else 34 if a < 1200 else 52) * (0.75 + some(r, 7) / 12)), seen=80, trees=45, most=90000,
        streets=('trunk', 'primary', 'secondary', 'tertiary', 'unclassified'), wide={'trunk': 18, 'primary': 16, 'secondary': 14, 'tertiary': 10, 'unclassified': 7}, woods=('皇居', '皇居外苑'),
        places={'東京タワー': 'Tokyo Tower', '歌舞伎座ギャラリー': 'Kabukiza', '銀座四丁目交差点': 'Ginza', '神田古書店街': 'Kanda Book Town', '東京ステーションギャラリー': 'Tokyo Station', '秋葉原UDX': 'Akihabara', '万世橋': 'Mansei Bridge', '科学技術館': 'Science Museum', '東京国立近代美術館': 'National Museum of Modern Art', '遊就館': 'Yasukuni'},
        spots=[('Imperial Palace', 35.68000, 139.75850), ('National Diet', 35.67590, 139.74700), ('Zojoji', 35.65750, 139.74950), ('Tsukiji', 35.66650, 139.77080), ('Hibiya Park', 35.67370, 139.75800), ('Nihonbashi', 35.68400, 139.77440), ('Budokan', 35.69330, 139.75050), ('Sakurada Gate', 35.67780, 139.75280)],
        sights=[('tokyotower', 35.65858, 139.74543, 35.65858, 139.74800, 48), ('yagura', 35.68170, 139.76070, 35.68100, 139.76200, 16), ('yagura', 35.68405, 139.75390, 35.68300, 139.75390, 14), ('yagura', 35.67980, 139.75350, 35.67900, 139.75450, 14)], look=tokyo),
}
