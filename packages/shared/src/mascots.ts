export const mascots = new Map<string, string>([
  ['01-potato', 'Картошка'],
  ['02-dumpling', 'Пельмень'],
  ['03-banana', 'Банан'],
  ['04-fried-egg', 'Яичница'],
  ['05-pizza', 'Пицца'],
  ['06-frog', 'Лягушка'],
  ['07-capybara', 'Капибара'],
  ['08-shark', 'Акула'],
  ['09-cactus', 'Кактус'],
  ['10-octopus', 'Осьминог'],
  ['11-alien', 'Инопланетянин'],
  ['12-robot', 'Робот'],
  ['13-axolotl', 'Аксолотль'],
  ['14-mushroom', 'Гриб'],
  ['15-toaster', 'Тостер'],
  ['16-bee', 'Пчела'],
  ['17-snail', 'Улитка'],
  ['18-ghost', 'Привидение'],
  ['19-dinosaur', 'Динозавр'],
  ['20-ramen', 'Рамен'],
  ['21-penguin', 'Пингвин'],
  ['22-jellyfish', 'Медуза'],
  ['23-croissant', 'Круассан'],
  ['24-avocado', 'Авокадо'],
  ['25-dragonfruit', 'Драконий фрукт'],
  ['26-popcorn', 'Попкорн'],
  ['27-slug', 'Слизень'],
  ['28-walrus', 'Морж'],
  ['29-grumpy-cloud', 'Хмурая тучка'],
  ['30-kettle', 'Чайник'],
]);

export const defaultMascot = '01-potato';
export const featuredMascots: readonly string[] = [
  defaultMascot,
  '02-dumpling',
  '21-penguin',
  '07-capybara',
  '12-robot',
  '28-walrus',
];

export function mascotUrl(id: string): string {
  return `/mascots/${id}.webp`;
}
