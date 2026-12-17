import { useState } from 'react';

const QUOTES = [
  'Whisk taking is part of the job.',
  'You’ve got this. The smoke alarm believes in you too.',
  'Every great chef once set water on fire. Allegedly.',
  '“To taste” means you are the boss now.',
  'If at first you don’t succeed, call it rustic.',
  'Measure twice, snack once. Or the other way round.',
  'The onions aren’t judging you. They just want you to cry.',
  'A recipe says two cloves of garlic. Your heart says six.',
  'Burnt is just extra caramelised with confidence.',
  'Lettuce begin.',
  'Dishes are tomorrow-you’s problem.',
  'Stay calm and pretend the lumps are intentional.',
  'Butter makes everything better. That’s not advice, it’s physics.',
  'Today’s forecast: a hundred percent chance of snacks.',
  'Taste as you go. Nobody counts the spoonfuls.',
  'Dough your best.',
  'If it looks wrong but smells right, it’s dinner.',
  'Salt: the answer when you don’t know what’s missing.',
  'Behind every good meal is someone who didn’t read the whole recipe.',
  'The oven is just a hot cupboard with big dreams.',
  'Keep calm and add cheese.',
  'Cooking is just chemistry you’re allowed to eat.',
  'Today’s special: whatever is left in the fridge.',
  'Don’t worry, the recipe photo didn’t look perfect on the first try either.',
  'Wash as you go, said no one who was having fun.',
  'Pasta la vista, hunger.',
  'Be the person your sourdough starter thinks you are.',
  'There’s no such thing as too much garlic, only too little courage.',
  'A watched pot never boils, but a forgotten one always does.',
  'Chop chop. Literally.',
  'Eggs-cellent work out there.',
  'Life is short. Preheat the oven.',
  'Soup’s on. Expectations are low. Spirits are high.',
  'Every recipe is a suggestion with a deadline.',
  'Be kind to your knives and they’ll be kind to your fingers.',
  'Tonight’s mood: slightly floured.',
];

const pick = (not: number) => {
  const next = Math.floor(Math.random() * (QUOTES.length - 1));
  return next >= not ? next + 1 : next;
};

/** One quiet line; a new one each visit, or on click. */
export function KitchenQuote() {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * QUOTES.length));
  return (
    <p className="mt-6 text-center">
      <button type="button" title="Another one" onClick={() => setIndex(pick)} className="rounded-lg px-3 py-1 font-display italic text-muted hover:text-ink">
        {QUOTES[index]}
      </button>
    </p>
  );
}
