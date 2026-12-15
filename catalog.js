// Fictional catalog. The profile histories and neighbors are generated deterministically.
export const profiles = [
  { id: 'nova', name: 'Nova', taste: 'Sci-Fi & Adventure' },
  { id: 'atlas', name: 'Atlas', taste: 'Thriller & Drama' },
  { id: 'iris', name: 'Iris', taste: 'Romance & Drama' },
  { id: 'echo', name: 'Echo', taste: 'Animation & Adventure' },
];

export const movies = [
  ['Red Meridian', 'Sci-Fi', 2023, 142, 'A cartographer stranded on a distant moon picks up an impossible distress call. The voice on the radio is her own.'],
  ['After Neon', 'Sci-Fi', 2022, 118, 'A courier who delivers memories across a rain-soaked city finds a childhood she thought she had lost inside her last package.'],
  ['The Visitors', 'Sci-Fi', 2019, 127, 'An immense ship hangs over a farming town. While the world waits for a message, a beekeeper notices a change in the hive.'],
  ['Below the Blue', 'Sci-Fi', 2021, 106, 'At the edge of a deep-sea colony, a diver hears a whale singing the same six notes as a signal from space.'],
  ['The Long Way Back', 'Thriller', 2018, 111, 'A red car returns to a vanished town every October. This year, a reporter is waiting at the turnoff.'],
  ['Night Market', 'Thriller', 2020, 104, 'A missing photographer leaves twelve rolls of film behind. A detective has one night to retrace the last roll through Tokyo.'],
  ['White Silence', 'Thriller', 2023, 116, 'A blizzard traps six guests at a mountain lodge. By morning a seventh set of footprints leads into the snow.'],
  ['Room 407', 'Thriller', 2017, 98, 'A hotel concierge recognizes a guest who checked out under a different name twenty years ago, looking exactly the same.'],
  ['The Last Sonata', 'Drama', 2021, 133, 'On the eve of her farewell performance, a pianist receives the unfinished final movement of a piece her sister wrote.'],
  ['Tide Lines', 'Drama', 2016, 101, 'A fisherman returns to the coast to sell his boat and finds a young apprentice already learning its secrets.'],
  ['One More Lap', 'Drama', 2022, 109, 'After a decade away, a former champion comes back to the track to coach the one athlete who refuses to race.'],
  ['Paper Skies', 'Drama', 2019, 94, 'A father and daughter spend their last summer in the valley building a kite big enough to carry a letter across the river.'],
  ['Higher Ground', 'Adventure', 2020, 128, 'A climber takes on the only peak missing from her mother’s journals, following a route that disappears halfway up the mountain.'],
  ['The Green Archive', 'Adventure', 2023, 121, 'A botanist follows a rare orchid deep into a lost city where the gardens have outlived their keepers.'],
  ['Island Express', 'Adventure', 2018, 102, 'Two sisters inherit a red biplane and a mail route through an archipelago that has one more island than the map shows.'],
  ['Sea of Sand', 'Adventure', 2021, 136, 'A caravan sets out across the dunes in search of a lake that appears only once in a generation.'],
  ['A Summer Apart', 'Romance', 2022, 110, 'Two old friends share a seaside villa for one last summer, each convinced the other has already moved on.'],
  ['Midnight Rain', 'Romance', 2017, 103, 'A sudden downpour strands two strangers under a Paris awning. Neither has the courage to admit the rain has stopped.'],
  ['The Spring Train', 'Romance', 2020, 112, 'An illustrator keeps missing her train every spring, just to spend ten more minutes with the florist on the platform.'],
  ['Only This Dance', 'Romance', 2019, 107, 'On the final evening of a celebrated dance hall, two former partners try to remember the steps that brought them together.'],
  ['Emberwood', 'Animation', 2023, 92, 'A young fox must carry the last spark of summer through a forest that has forgotten how to wake up.'],
  ['Little Circuit', 'Animation', 2021, 97, 'A pocket-sized robot with a very big toolbox sets off to switch the lights back on in a silent city.'],
  ['The House Above', 'Animation', 2018, 89, 'When the clouds lift a tiny cottage out to sea, its new owner learns to steer by following a family of migrating birds.'],
  ['Moonwater', 'Animation', 2022, 95, 'A little dragon who is afraid of the dark befriends the stars reflected in a mountain lake.'],
].map(([title, genre, year, minutes, plot], i) => ({
  id: String(i+1).padStart(2, '0'), title, genre, year, minutes, plot
}));
