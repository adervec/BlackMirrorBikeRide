// Common makers, recognised by the name a device broadcasts or the maker it
// reports. Only used for wording; an unknown device works just as well.
const MAKERS = [
  [/^IC Bike/i, 'Schwinn', 'IC4 or Bowflex C6'], [/schwinn/i, 'Schwinn'], [/bowflex|^BFX/i, 'Bowflex'],
  [/kickr|wahoo|tickr/i, 'Wahoo'], [/tacx|^neo/i, 'Tacx'], [/elite|direto|suito|justo|zumo/i, 'Elite'], [/saris|^H3|cycleops/i, 'Saris'],
  [/garmin|fenix|forerunner|venu|epix|instinct|^HRM/i, 'Garmin'], [/polar|^H10|^H9/i, 'Polar'], [/favero|assioma/i, 'Favero'],
  [/stages/i, 'Stages'], [/keiser|^M3/i, 'Keiser'], [/magene/i, 'Magene'], [/coospo/i, 'Coospo'], [/jetblack/i, 'JetBlack'], [/zwift/i, 'Zwift']
];
export function describeDevice(name = '', info = {}) {
  const hit = MAKERS.find(([re]) => re.test(name)) || MAKERS.find(([re]) => re.test(info.maker || ''));
  const maker = hit?.[1] || info.maker || '', model = info.model || hit?.[2] || '';
  return {
    maker, model,
    estimated: /Schwinn|Bowflex/.test(maker), // these work out watts from the knob and the cadence, with no power meter
    watch: maker === 'Garmin' && !/^HRM/i.test(name)
  };
}
