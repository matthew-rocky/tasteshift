import movieData from './data/audience.json' with { type: 'json' }

// These personas have fictional preferences. Film identities and community means come from MovieLens.
export const profiles = [
  { id: 'nova', name: 'Nova', taste: 'Sci-Fi & Adventure' },
  { id: 'atlas', name: 'Atlas', taste: 'Thriller & Drama' },
  { id: 'iris', name: 'Iris', taste: 'Romance & Drama' },
  { id: 'echo', name: 'Echo', taste: 'Animation & Adventure' },
];

export const audience = movieData.audience
export const ratingsDate = 'December 15, 2026'

// Keyed by MovieLens MovieID, never by title or the display position. See FILMS.md.
const metadata = {
  2571: {"genre":"Sci-Fi","imdbId":"tt0133093","imdb":8.7,"tmdb":603,"minutes":136,"focus":46,"plot":"A hacker follows a stranger into a world where the rules of everyday life no longer hold. A choice between two pills will decide what he sees next."},
  1270: {"genre":"Sci-Fi","imdbId":"tt0088763","imdb":8.5,"tmdb":105,"minutes":116,"focus":68,"plot":"Marty McFly lands in 1955 and accidentally keeps his parents from falling in love. He has one week to bring them together and find a way home."},
  589: {"genre":"Sci-Fi","imdbId":"tt0103064","imdb":8.6,"tmdb":280,"minutes":137,"focus":60,"plot":"A machine sent to protect John Connor must earn his trust before a shape-shifting pursuer finds him."},
  2363: {"genre":"Sci-Fi","imdbId":"tt0047034","imdb":7.6,"tmdb":1678,"minutes":96,"focus":45,"plot":"Ships disappear off the coast of Japan. When a giant creature surfaces, a scientist must decide whether to reveal a discovery of his own."},
  50: {"genre":"Thriller","imdbId":"tt0114814","imdb":8.5,"tmdb":629,"minutes":106,"focus":39,"plot":"Five men meet in a police lineup. After a disastrous job at the docks, a survivor tells an investigator how they got there."},
  593: {"genre":"Thriller","imdbId":"tt0102926","imdb":8.6,"tmdb":274,"minutes":119,"focus":42,"plot":"An FBI trainee asks an imprisoned psychiatrist for help finding a missing woman. Each answer comes at the cost of a personal secret."},
  608: {"genre":"Thriller","imdbId":"tt0116282","imdb":8.1,"tmdb":275,"minutes":98,"focus":80,"plot":"A car salesman hires two men to kidnap his wife. A Minnesota police chief follows the trail through a snowbound stretch of highway."},
  2762: {"genre":"Thriller","imdbId":"tt0167404","imdb":8.2,"tmdb":745,"minutes":107,"focus":56,"plot":"A psychologist tries to help a frightened boy who claims he can see people no one else can."},
  318: {"genre":"Drama","imdbId":"tt0111161","imdb":9.3,"tmdb":278,"minutes":142,"focus":48,"plot":"A banker serving a life sentence in a Maine prison forms a friendship with Red, a man who can get almost anything inside the walls."},
  858: {"genre":"Drama","imdbId":"tt0068646","imdb":9.2,"tmdb":238,"minutes":175,"focus":63,"plot":"Michael Corleone has kept his distance from the family business. An attack on his father pulls him into a struggle over who will lead it."},
  2858: {"genre":"Drama","imdbId":"tt0169547","imdb":8.3,"tmdb":14,"minutes":122,"focus":62,"plot":"A suburban father makes a series of impulsive decisions as the carefully maintained routines of his family begin to unravel."},
  2028: {"genre":"Drama","imdbId":"tt0120815","imdb":8.6,"tmdb":857,"minutes":169,"focus":51,"plot":"After the Normandy landings, a small squad crosses France to find a paratrooper whose three brothers have died."},
  1198: {"genre":"Adventure","imdbId":"tt0082971","imdb":8.4,"tmdb":85,"minutes":115,"focus":57,"plot":"An archaeologist races across continents to find a lost artifact before a rival expedition can take it."},
  260: {"genre":"Adventure","imdbId":"tt0076759","imdb":8.6,"tmdb":11,"minutes":121,"focus":65,"plot":"A farm boy discovers a message hidden in a droid and sets off with an old Jedi and a smuggler to rescue a princess."},
  480: {"genre":"Adventure","imdbId":"tt0107290","imdb":8.2,"tmdb":329,"minutes":127,"focus":78,"plot":"Two paleontologists visit an island where dinosaurs have been brought back to life. A power failure turns the private tour into a fight to get home."},
  1197: {"genre":"Adventure","imdbId":"tt0093779","imdb":8,"tmdb":2493,"minutes":99,"focus":70,"plot":"A grandfather reads a tale of true love, a masked swordsman and a rescue mission to his skeptical grandson."},
  1721: {"genre":"Romance","imdbId":"tt0120338","imdb":8,"tmdb":597,"minutes":194,"focus":57,"plot":"An artist and a young woman traveling first class fall in love on the maiden voyage of an ocean liner bound for New York."},
  1265: {"genre":"Romance","imdbId":"tt0107048","imdb":8,"tmdb":137,"minutes":101,"focus":67,"plot":"A television weatherman wakes up to the same small-town celebration every morning. Everyone else gets a fresh start."},
  912: {"genre":"Romance","imdbId":"tt0034583","imdb":8.5,"tmdb":289,"minutes":102,"focus":67,"plot":"In wartime Morocco, a café owner must decide whether to help a former love and her husband escape to America."},
  1307: {"genre":"Romance","imdbId":"tt0098635","imdb":7.7,"tmdb":639,"minutes":96,"focus":57,"plot":"A shared drive to New York begins a friendship that keeps bringing two people back to the same question about love."},
  1: {"genre":"Animation","imdbId":"tt0114709","imdb":8.3,"tmdb":862,"minutes":81,"focus":56,"plot":"A cowboy doll loses his place as Andy’s favorite toy to a space ranger who believes he is on a real mission."},
  588: {"genre":"Animation","imdbId":"tt0103639","imdb":8,"tmdb":812,"minutes":91,"focus":63,"plot":"A young man finds a magic lamp and asks a genie to turn him into a prince. Keeping up the disguise proves harder than making the wish."},
  364: {"genre":"Animation","imdbId":"tt0110357","imdb":8.5,"tmdb":8587,"minutes":89,"focus":76,"plot":"A young lion leaves home after losing his father. Years later, an old friend asks him to return to the kingdom he left behind."},
  2355: {"genre":"Animation","imdbId":"tt0120623","imdb":7.2,"tmdb":9487,"minutes":95,"focus":53,"plot":"An inventive ant recruits a troupe of circus performers to defend his colony, convinced he has found a team of experienced heroes."},
}

export const movies = movieData.movies.map(record => {
  const details = metadata[record.movieId]
  if (!details || !record.genres.includes(details.genre)) throw Error('Missing film metadata for ' + record.title)
  return { ...record, ...details }
})
