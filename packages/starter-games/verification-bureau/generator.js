/**
 * Edison's Verification Bureau — Pure Procedural Generator & Constructive Verifier
 * Zero DOM dependencies: runs identically in browser iframes and Node automated tests.
 *
 * Includes a 126-fact verified science/nature/math/geography/systems knowledge graph!
 *  - Core: Alternating Training Crate Rebalancer (Dataset Bias) & Privacy Shield Stamp (PII safety)
 *  - Medium: Split-screen Hallucination Scanner (3-sentence AI report vs. Verified Field Guide cards)
 *  - Extended Hard: Multi-source Fact / Opinion / Subtle Numeric-Unit Auditing + Live XploreOS Telemetry
 */

import { createRng } from '../_sdk/procedural-director.js';

// ============================================================================
// 126-FACT VERIFIED FIELD GUIDE KNOWLEDGE GRAPH
// Format: [id, cat, subject, verified, hallucination, numHallucination, opinion, keyStat]
// ============================================================================

const RAW_FACTS = [
  // --- ANIMALS & NATURE (28) ---
  ['FG-001', 'animals', 'Honeybees', 'Honeybees huddle inside their hive and vibrate their wing muscles to stay warm in winter.', 'Honeybees hibernate buried in underwater pond mud all winter long.', 'Honeybees have 12 legs and build hives out of wet gravel.', 'Honeybees are way cooler than butterflies.', 'Cluster in hive (6 legs)'],
  ['FG-002', 'animals', 'Penguins', 'Penguins are flightless birds that use their flipper-like wings to swim underwater.', 'Penguins fly south across the Sahara Desert every autumn.', 'Penguins have 4 wings and breathe underwater with gills.', 'Penguins look funnier than any other bird in tuxedos.', 'Flightless swimmers (2 wings)'],
  ['FG-003', 'animals', 'Octopuses', 'An octopus has 3 hearts, blue copper-based blood, and 8 flexible arms.', 'An octopus has 1 wooden heart and hops along desert dunes.', 'An octopus has 12 arms and 7 hearts inside its shell.', 'Octopuses are the smartest sea creatures of all.', '3 hearts · 8 arms'],
  ['FG-004', 'animals', 'Blue Whale', 'The blue whale is the largest animal known to have ever lived on Earth.', 'The blue whale is smaller than a school bus and lives in mountain lakes.', 'The blue whale is a cold-blooded fish with 300 sharp claws.', 'Blue whales sing the prettiest songs in the ocean.', 'Largest mammal on Earth'],
  ['FG-005', 'animals', 'Cheetah', 'Cheetahs are the fastest land animals and can sprint around 60 to 70 mph in short bursts.', 'Cheetahs move slower than garden snails and sleep hanging upside down.', 'Cheetahs can sprint 300 mph nonstop for 14 hours.', 'Cheetahs have the coolest spotted fur.', '60–70 mph sprint'],
  ['FG-006', 'animals', 'Owls', 'Many owls can rotate their necks up to 270 degrees because their eyes are tube-shaped and fixed.', 'Owls can spin their heads in 5 full circles like a helicopter blade.', 'Owls can rotate their heads only 25 degrees to the left.', 'Owls sound spookier than wolves at night.', 'Up to 270° neck turn'],
  ['FG-007', 'animals', 'Frogs', 'Frogs are amphibians that begin life as water-breathing tadpoles before growing legs and lungs.', 'Frogs hatch directly into winged birds that nest in pine trees.', 'Frogs stay tadpoles for 40 years before growing 6 legs.', 'Tree frogs are cuter than turtles.', 'Amphibian metamorphosis'],
  ['FG-008', 'animals', 'Sea Otters', 'Sea otters often hold paws while floating on their backs so they do not drift apart in the tide.', 'Sea otters build skyscraper towers out of icebergs to sleep inside.', 'Sea otters weigh 9,000 pounds and have no fur.', 'Sea otters are the friendliest ocean animals.', 'Float & hold paws'],
  ['FG-009', 'animals', 'Giraffes', 'Giraffes have 7 neck vertebrae—the exact same number of neck bones as humans.', 'Giraffes have 75 tiny rubber neck bones stacked like springs.', 'Giraffes have 42 neck vertebrae in their long necks.', 'Giraffes would make awesome basketball players.', '7 neck bones'],
  ['FG-010', 'animals', 'Monarch Butterfly', 'Monarch butterflies migrate thousands of miles south to warmer forests for the winter.', 'Monarch butterflies dig deep underground tunnels to stay warm in snowstorms.', 'Monarch butterflies weigh 4 pounds each when migrating.', 'Monarch wings are the prettiest orange in nature.', 'Multi-thousand mile migration'],
  ['FG-011', 'animals', 'Bats', 'Bats are the only mammals capable of true sustained flight using winged hands.', 'Bats are tiny feathered reptiles that cannot fly at all.', 'Bats are insects with 6 papery wings and 4 antennae.', 'Bats are much more interesting than squirrels.', 'Only flying mammals'],
  ['FG-012', 'animals', 'Camels', 'A camel stores fat—not liquid water—inside its hump to use as energy in the desert.', 'A camel hump is a glass water tank filled with chilled lemonade.', 'A camel stores 500 gallons of ice cubes inside its ears.', 'Camels look sillier when they chew.', 'Hump stores fat'],
  ['FG-013', 'animals', 'Sharks', 'A shark skeleton is made of flexible cartilage rather than hard bone.', 'A shark skeleton is built out of solid granite rock plates.', 'Sharks have 400 heavy steel bones in their tail fin.', 'Hammerhead sharks are the neatest fish.', 'Cartilage skeleton'],
  ['FG-014', 'animals', 'Polar Bears', 'Polar bears actually have black skin underneath their clear hollow fur to absorb warmth.', 'Polar bears paint their own fur white using frozen chalk each morning.', 'Polar bears live exclusively at the South Pole near penguins.', 'Polar bears look super cozy in the snow.', 'Black skin · Arctic'],
  ['FG-015', 'animals', 'Hummingbirds', 'Hummingbirds are the only birds that can fly steadily backwards as well as hover in place.', 'Hummingbirds are too heavy to fly and hop like kangaroos instead.', 'Hummingbirds flap their wings only 2 times per minute.', 'Hummingbirds are the most magical garden visitors.', 'Can hover & fly backwards'],
  ['FG-016', 'animals', 'Dolphins', 'Dolphins are marine mammals that breathe air through a blowhole on top of their heads.', 'Dolphins are scaly fish that breathe underwater using four gills.', 'Dolphins can stay underwater for 12 days without breathing air.', 'Dolphins are the happiest swimmers in the sea.', 'Air-breathing mammals'],
  ['FG-017', 'animals', 'Fireflies', 'Fireflies create light through a chemical reaction called bioluminescence with almost no heat.', 'Fireflies carry tiny glowing battery bulbs plugged into their tails.', 'Fireflies burn at 500 degrees Celsius when they blink.', 'Watching fireflies is the best part of summer.', 'Cold bioluminescence'],
  ['FG-018', 'animals', 'Elephants', 'African elephants are the largest land animals and use their trunks to smell, grab, and drink.', 'Elephants fly short distances by flapping their trunks like propellers.', 'Elephants are smaller than house cats and have 2 trunks.', 'Elephants are the gentlest giants.', 'Largest land mammal'],
  ['FG-019', 'animals', 'Kangaroos', 'Kangaroos are marsupials that carry their newborn joeys inside a warm front pouch.', 'Kangaroos lay hard speckled eggs inside treetop nests.', 'Kangaroos have 4 pouches and walk only backwards.', 'Kangaroos have the bounciest hops.', 'Marsupial pouch'],
  ['FG-020', 'animals', 'Spiders', 'Spiders are arachnids with 8 legs and 2 main body segments, not 6-legged insects.', 'Spiders are 6-legged insects with 4 fluttering butterfly wings.', 'Spiders have 14 legs and 5 separate heads.', 'Garden spiders spin the coolest geometric art.', '8 legs · 2 segments'],
  ['FG-021', 'animals', 'Sea Turtles', 'Sea turtles are reptiles whose shells are fused directly to their spine and ribs.', 'Sea turtles can step completely out of their shells to go jogging.', 'Sea turtles breathe underwater with gills and have 10 flippers.', 'Sea turtles look super peaceful gliding over coral.', 'Shell fused to ribs'],
  ['FG-022', 'animals', 'Beavers', 'Beavers build dams across streams using branches and mud to create deep safe ponds.', 'Beavers build brick skyscrapers on mountaintops out of melted glass.', 'Beavers have no teeth and glue rocks together with honey.', 'Beavers are nature’s most impressive builders.', 'Build branch & mud dams'],
  ['FG-023', 'animals', 'Chameleons', 'Chameleons can move each eye independently to scan two directions at the same time.', 'Chameleons have zero eyes and navigate only by bouncing echoes.', 'Chameleons have 6 eyes arranged in a circle.', 'Chameleons are the funniest lizards.', 'Independent-moving eyes'],
  ['FG-024', 'animals', 'Flamingos', 'Flamingos get their pink color from natural pigments in the shrimp and algae they eat.', 'Flamingos turn pink from swimming in strawberry milkshake lagoons.', 'Flamingos are born bright neon purple with 3 beaks.', 'Flamingos look fancy standing on one leg.', 'Diet gives pink color'],
  ['FG-025', 'animals', 'Sloths', 'Three-toed sloths spend most of their lives hanging slowly in tropical rainforest canopies.', 'Three-toed sloths race across icy Arctic glaciers at highway speeds.', 'Sloths sprint 45 mph across desert sand dunes.', 'Sloths have the best nap schedule ever.', 'Slow canopy climbers'],
  ['FG-026', 'animals', 'Koalas', 'Koalas live in Australia and eat mostly eucalyptus leaves, sleeping up to 18 hours a day.', 'Koalas live in snowy Antarctica and hunt giant squid in the sea.', 'Koalas eat 80 pounds of spicy peppers every morning.', 'Koalas look like living teddy bears.', 'Australia · Eucalyptus'],
  ['FG-027', 'animals', 'Earthworms', 'Earthworms help soil stay healthy by tunneling underground and recycling dead leaves.', 'Earthworms build wooden birdhouses high up in oak tree branches.', 'Earthworms have 22 hard bony legs and sharp fangs.', 'Earthworms are unsung garden heroes.', 'Aerate & enrich soil'],
  ['FG-028', 'animals', 'Ants', 'Many ants can lift objects 10 to 50 times heavier than their own tiny body weight.', 'Ants cannot lift even a single crumb and float everywhere on clouds.', 'Ants weigh 5 pounds each and live solo on icebergs.', 'Ant colonies are more organized than busy cities.', 'Lift 10–50× body weight'],

  // --- SPACE & SKY (22) ---
  ['FG-029', 'space', 'Solar System Planets', 'There are 8 recognized planets orbiting our Sun in the Solar System.', 'There are 24 wooden planets orbiting Earth in a square.', 'There are 14 recognized planets orbiting our Sun.', 'Saturn is definitely the coolest planet of all.', '8 planets'],
  ['FG-030', 'space', 'Mercury', 'Mercury is the closest planet to the Sun and takes only 88 Earth days to orbit once.', 'Mercury is the farthest planet from the Sun and is covered in jungle ferns.', 'Mercury takes 880 Earth years to finish one orbit.', 'Mercury would be way too sunny for recess.', 'Closest · 88-day orbit'],
  ['FG-031', 'space', 'Venus', 'Venus is the hottest planet in our Solar System because its thick atmosphere traps heat.', 'Venus is frozen solid with oceans of snow cones and icicles.', 'Venus is the coldest planet at minus 400 degrees.', 'Venus shines brighter than any jewel in the dusk sky.', 'Hottest planet'],
  ['FG-032', 'space', 'Earth Orbit', 'Earth takes about 365.25 days to complete one full trip around the Sun.', 'Earth completes a full trip around the Sun every 12 hours.', 'Earth takes 100 days to orbit the Sun once.', 'Earth is the coziest planet in the galaxy.', '365.25 days / year'],
  ['FG-033', 'space', 'Mars', 'Mars looks reddish because iron-rich dust on its surface has rusted over time.', 'Mars glows bright red because it is covered in giant tomato soup lakes.', 'Mars has 12 rings and 40 oceans of liquid lava.', 'Mars would be an exciting place to drive a rover.', 'Red iron-oxide dust'],
  ['FG-034', 'space', 'Jupiter', 'Jupiter is the largest planet in our Solar System and has a giant storm called the Great Red Spot.', 'Jupiter is the tiniest pebble planet smaller than our Moon.', 'Jupiter has a solid glass surface and zero clouds.', 'Jupiter’s swirling stripes look like a painted marble.', 'Largest planet'],
  ['FG-035', 'space', 'Saturn', 'Saturn’s famous rings are made mostly of billions of chunks of ice and rock.', 'Saturn’s rings are giant solid hula hoops spun out of cotton candy.', 'Saturn’s rings are made of 3 solid brass bars.', 'Saturn looks fancier than Jupiter.', 'Ice & rock rings'],
  ['FG-036', 'space', 'Uranus', 'Uranus rotates tilted sharply on its side compared to the other planets.', 'Uranus never spins at all and is shaped like a cube.', 'Uranus orbits closer to the Sun than Mercury.', 'Uranus has the prettiest pale blue color.', 'Tilted ~98° on its side'],
  ['FG-037', 'space', 'Neptune', 'Neptune is the farthest known major planet from the Sun and has super-fast icy winds.', 'Neptune sits right between Earth and Mars with warm sandy beaches.', 'Neptune is only 5 miles away from Earth’s Moon.', 'Neptune sounds like a mysterious ocean world.', '8th planet · Fast winds'],
  ['FG-038', 'space', 'The Moon', 'The Moon does not make its own light; it shines by reflecting sunlight back toward Earth.', 'The Moon shines because giant glowing lanterns hang inside its cheese caves.', 'The Moon orbits the Sun every 3 hours without orbiting Earth.', 'A full moon makes night hikes feel magical.', 'Reflects sunlight'],
  ['FG-039', 'space', 'Moon Gravity', 'Gravity on the Moon is about one-sixth as strong as gravity on Earth.', 'Gravity on the Moon is 50 times heavier than on Earth so astronauts cannot jump.', 'Gravity on the Moon is 6 times stronger than on Earth.', 'Bouncing on the Moon would be the best playground ever.', '1/6 Earth gravity'],
  ['FG-040', 'space', 'The Sun', 'The Sun is a medium-sized star at the center of our Solar System, about 93 million miles from Earth.', 'The Sun is a giant campfire burning oak logs floating near the clouds.', 'The Sun is only 930 miles away from Earth.', 'Sunrises are prettier than sunsets.', 'Star · ~93M miles away'],
  ['FG-041', 'space', 'Light Travel', 'Sunlight takes about 8 minutes to travel from the Sun to Earth.', 'Sunlight takes 6 whole weeks to crawl from the Sun to Earth.', 'Sunlight takes 80 hours to reach Earth.', 'Light speed is the most mind-blowing number in science.', '~8 minutes Sun → Earth'],
  ['FG-042', 'space', 'Milky Way', 'Our Solar System lives inside a spiral galaxy called the Milky Way.', 'Our Solar System floats inside a square cloud called the Pancake Box.', 'The Milky Way galaxy contains only 12 stars.', 'Looking at the Milky Way makes you feel tiny and curious.', 'Spiral galaxy'],
  ['FG-043', 'space', 'Solar Eclipse', 'A solar eclipse happens when the Moon moves directly between the Sun and Earth.', 'A solar eclipse happens when Mars parks behind Jupiter for a picnic.', 'A solar eclipse happens every Tuesday afternoon.', 'Seeing a solar eclipse is unforgettable.', 'Moon blocks Sun'],
  ['FG-044', 'space', 'Earth Rotation', 'Earth spins once on its axis roughly every 24 hours, creating day and night.', 'Day and night happen because someone flips a giant switch on the Moon.', 'Earth spins once on its axis every 90 hours.', 'Starry nights are better than cloudy afternoons.', '24-hour rotation'],
  ['FG-045', 'space', 'Comets', 'Comets are icy bodies that grow glowing tails of gas and dust when they swing close to the Sun.', 'Comets are flaming paper airplanes folded by astronauts on Mars.', 'Comets are made of solid gold bricks with wooden sails.', 'Comets look like cosmic paintbrushes.', 'Ice & dust · Solar tail'],
  ['FG-046', 'space', 'Mars Moons', 'Mars has 2 small potato-shaped moons named Phobos and Deimos.', 'Mars has 99 giant glowing purple moons arranged in a ring.', 'Mars has 12 Earth-sized moons.', 'Phobos and Deimos are super fun names to say.', '2 moons'],
  ['FG-047', 'space', 'International Space Station', 'The International Space Station orbits about 250 miles above Earth’s surface.', 'The International Space Station is parked underground beneath the Pacific Ocean.', 'The International Space Station orbits 25,000,000 miles past Pluto.', 'Floating in the Space Station looks like awesome fun.', '~250 miles altitude'],
  ['FG-048', 'space', 'Aurora', 'Auroras glow near Earth’s poles when charged particles from the Sun meet gases in our upper atmosphere.', 'Auroras happen when polar bears shine giant green flashlights into the clouds.', 'Auroras only occur at the hot Equator at noon.', 'Green auroras are the prettiest sky show.', 'Solar particles + atmosphere'],
  ['FG-049', 'space', 'Constellations', 'Constellations are star patterns named by people, even though their stars sit at very different distances.', 'Constellations are giant neon wires physically tying stars together in space.', 'All stars in a constellation are glued exactly 10 feet apart.', 'Orion is the easiest constellation to spot.', 'Apparent star patterns'],
  ['FG-050', 'space', 'Seasons', 'Earth’s seasons happen mainly because Earth’s axis is tilted about 23.5 degrees as it orbits the Sun.', 'Winter happens because the Sun turns off half its burners in December.', 'Earth’s axis is tilted 90 degrees straight sideways.', 'Autumn leaves make fall the best season.', '23.5° axial tilt'],

  // --- EARTH & GEOGRAPHY (22) ---
  ['FG-051', 'geography', 'Continents', 'Earth’s land is commonly grouped into 7 continents: Africa, Antarctica, Asia, Europe, North America, Australia, and South America.', 'Earth has only 2 floating continents made of coral sponge.', 'Earth has 19 major continents.', 'Exploring a new continent sounds thrilling.', '7 continents'],
  ['FG-052', 'geography', 'Pacific Ocean', 'The Pacific Ocean is the largest and deepest ocean on Earth.', 'The Pacific Ocean is a shallow freshwater puddle in central Europe.', 'The Pacific Ocean covers only 2 percent of Earth.', 'The Pacific coastline has the best waves.', 'Largest & deepest ocean'],
  ['FG-053', 'geography', 'Mount Everest', 'Mount Everest in the Himalayas is the tallest mountain above sea level at about 29,032 feet.', 'Mount Everest is a flat grassy meadow in the middle of Florida.', 'Mount Everest is only 900 feet tall.', 'Climbing snowy peaks looks breathtaking.', '~29,032 ft above sea level'],
  ['FG-054', 'geography', 'Antarctica', 'Antarctica is the coldest, driest, and windiest continent on Earth.', 'Antarctica is a steamy tropical rainforest full of banana trees.', 'Antarctica has a year-round temperature of 95°F.', 'Antarctica seems like another planet.', 'Coldest continent'],
  ['FG-055', 'geography', 'Sahara Desert', 'The Sahara in northern Africa is the largest hot desert on Earth.', 'The Sahara is a giant icy glacier covered in penguins.', 'The Sahara receives 200 inches of rain every week.', 'Sand dunes look awesome at sunset.', 'Largest hot desert'],
  ['FG-056', 'geography', 'Amazon Rainforest', 'The Amazon rainforest in South America is the largest tropical rainforest in the world.', 'The Amazon rainforest is located at the freezing North Pole.', 'The Amazon rainforest has only 14 trees left.', 'Rainforests are full of the most amazing wildlife.', 'Largest tropical rainforest'],
  ['FG-057', 'geography', 'Equator', 'The Equator is an imaginary line at 0 degrees latitude circling the middle of Earth.', 'The Equator is a giant yellow painted highway wrapped around the Moon.', 'The Equator runs at 90 degrees latitude across the North Pole.', 'Maps are fun to trace with your finger.', '0° latitude'],
  ['FG-058', 'geography', 'Water Cycle', 'In the water cycle, liquid water evaporates into vapor, condenses into clouds, and falls as precipitation.', 'Rain clouds are filled by giant flying whales carrying buckets from the ocean.', 'Water vapor turns directly into solid steel inside clouds.', 'Watching rainclouds build is super relaxing.', 'Evaporation → Condensation → Rain'],
  ['FG-059', 'geography', 'Mariana Trench', 'The Mariana Trench in the Pacific Ocean contains the deepest known point in Earth’s oceans.', 'The Mariana Trench is a tall dry mountain range in Canada.', 'The Mariana Trench is only 15 feet deep.', 'Deep-sea creatures are wildly mysterious.', 'Deepest ocean trench (~36,000 ft)'],
  ['FG-060', 'geography', 'Volcanoes', 'Volcanoes erupt when molten rock called magma rises from beneath Earth’s crust and becomes lava.', 'Volcanoes erupt because underground dragons sneeze red paint.', 'Lava is always freezing cold below 0 degrees Celsius.', 'Volcano science experiments are the most fun.', 'Magma → Lava'],
  ['FG-061', 'geography', 'Great Barrier Reef', 'The Great Barrier Reef off the coast of Australia is the world’s largest coral reef system.', 'The Great Barrier Reef is a stone wall built across the Sahara Desert.', 'The Great Barrier Reef is only 10 yards long.', 'Snorkeling near bright coral looks amazing.', 'Off Australia · Largest reef'],
  ['FG-062', 'geography', 'Compass', 'A magnetic compass needle aligns with Earth’s magnetic field to point toward magnetic north.', 'A compass needle always points toward the nearest pizza bakery.', 'A compass has 3 needles that only point downward.', 'Learning to use a compass makes hiking feel like an adventure.', 'Points magnetic north'],
  ['FG-063', 'geography', 'Ocean Water', 'About 71 percent of Earth’s surface is covered by water, mostly salty oceans.', 'About 99 percent of Earth’s surface is dry desert sand.', 'Only 12 percent of Earth’s surface is covered by water.', 'The ocean blue looks gorgeous from space.', '~71% Earth surface'],
  ['FG-064', 'geography', 'Glaciers', 'Glaciers are huge, slow-moving rivers of compacted snow and ice that carve valleys over centuries.', 'Glaciers sprint downhill at 90 miles per hour every afternoon.', 'Glaciers are made of hot melted butter.', 'Blue glacier ice looks like crystal.', 'Slow rivers of ice'],
  ['FG-065', 'geography', 'Grand Canyon', 'The Grand Canyon in Arizona was carved over millions of years largely by the Colorado River.', 'The Grand Canyon was dug in one weekend by a giant bulldozer.', 'The Grand Canyon is located in downtown Tokyo.', 'The canyon rock layers look like a giant rainbow cake.', 'Carved by Colorado River'],
  ['FG-066', 'geography', 'Fossils', 'Fossils are preserved remains or traces of ancient plants and animals found mostly in sedimentary rock.', 'Fossils are plastic toys buried last week by playful squirrels.', 'Fossils only form inside floating rainclouds.', 'Hunting for fossils is the coolest outdoor hobby.', 'Preserved in sedimentary rock'],
  ['FG-067', 'geography', 'Tides', 'Ocean high and low tides are caused mainly by the gravitational pull of the Moon and the Sun.', 'Ocean tides happen because giant fish take turns jumping in and out of the sea.', 'Ocean tides happen once every 10 years.', 'Exploring tidepools at low tide is super exciting.', 'Moon & Sun gravity'],
  ['FG-068', 'geography', 'Greenland', 'Greenland is the world’s largest island that is not classified as a continent.', 'Greenland is the tiniest coral pebble in the Pacific.', 'Greenland sits right on the hot tropical Equator.', 'Island maps are fun to explore.', 'World’s largest island'],
  ['FG-069', 'geography', 'Geysers', 'Geysers shoot tall plumes of hot water and steam when underground water is heated by hot rock.', 'Geysers are giant garden sprinklers buried under national parks.', 'Geysers spray frozen dry sand instead of water.', 'Watching Old Faithful erupt is unforgettable.', 'Geothermal hot water & steam'],
  ['FG-070', 'geography', 'Nile River', 'The Nile River in northeastern Africa flows northward for more than 4,100 miles into the Mediterranean Sea.', 'The Nile River flows straight up into the sky through a giant straw.', 'The Nile River is only 40 miles long.', 'Riverboats look like a relaxing way to travel.', '~4,100+ miles · Africa'],
  ['FG-071', 'geography', 'Atmosphere Oxygen', 'Earth’s air is about 78 percent nitrogen and 21 percent oxygen.', 'Earth’s air is 95 percent helium and 5 percent cinnamon.', 'Earth’s air is 99 percent solid carbon.', 'Fresh mountain air feels awesome to breathe.', '78% N₂ · 21% O₂'],
  ['FG-072', 'geography', 'Earthquakes', 'Earthquakes happen when giant slabs of Earth’s crust called tectonic plates suddenly slip along a fault.', 'Earthquakes happen whenever hippos jump at the same time in a zoo.', 'Earthquakes only happen on the surface of clouds.', 'Studying geology helps keep cities safer.', 'Tectonic plate slip'],

  // --- MATH & GEOMETRY (20) ---
  ['FG-073', 'math', 'Triangle Angles', 'The three interior angles of any flat triangle always add up to 180 degrees.', 'The angles inside a triangle add up to 500 degrees whenever it is painted blue.', 'The three interior angles of a triangle always add up to 90 degrees.', 'Triangles are the sturdiest and coolest shapes.', 'Sum = 180°'],
  ['FG-074', 'math', 'Right Angle', 'A right angle measures exactly 90 degrees, like the corner of a square.', 'A right angle bends into a floppy oval with zero corners.', 'A right angle measures exactly 45 degrees.', 'Squares look neater than wobbly blobs.', '90° corner'],
  ['FG-075', 'math', 'Full Circle', 'A complete turn all the way around a circle measures 360 degrees.', 'A full circle measures 100 inches around every single time.', 'A complete circle turn measures 180 degrees.', 'Spinning in a circle is fun on a swing.', '360° full turn'],
  ['FG-076', 'math', 'Hexagon', 'A hexagon is a polygon with exactly 6 straight sides, just like honeycomb cells.', 'A hexagon is a curved banana shape with 15 wobbly corners.', 'A hexagon has exactly 8 straight sides.', 'Hexagons make the coolest tiling patterns.', '6 sides'],
  ['FG-077', 'math', 'Octagon', 'An octagon is a polygon with 8 straight sides, like a standard red stop sign.', 'An octagon is a 3-sided pizza slice.', 'An octagon has 5 straight sides.', 'Stop signs are the easiest polygon to spot on the road.', '8 sides'],
  ['FG-078', 'math', 'Pentagon', 'A pentagon is a flat polygon with exactly 5 straight sides and 5 corners.', 'A pentagon has 12 rounded wheels instead of sides.', 'A pentagon has 6 straight sides.', 'Drawing neat pentagons is a fun challenge.', '5 sides'],
  ['FG-079', 'math', 'Cube Faces', 'A standard 3D cube has 6 equal square faces, 12 edges, and 8 corners.', 'A cube is completely round with 0 edges and 1 shiny face.', 'A 3D cube has 4 square faces and 20 corners.', 'Building towers with cubes is awesome.', '6 faces · 12 edges · 8 vertices'],
  ['FG-080', 'math', 'Hours in a Day', 'One full calendar day has exactly 24 hours.', 'One calendar day has 100 hours on weekends.', 'One calendar day has 12 hours total.', 'Saturdays always feel like they go by too fast.', '24 hours / day'],
  ['FG-081', 'math', 'Minutes in an Hour', 'There are exactly 60 minutes in 1 hour.', 'There are 100 minutes in every hour on a digital clock.', 'There are 45 minutes in 1 hour.', 'An hour of playtime feels way shorter than an hour of chores.', '60 min / hour'],
  ['FG-082', 'math', 'Seconds in a Minute', 'There are exactly 60 seconds in 1 minute.', 'There are 20 seconds in a minute when you run fast.', 'There are 100 seconds in 1 minute.', 'Counting down 60 seconds builds suspense.', '60 sec / min'],
  ['FG-083', 'math', 'Centimeters in Meter', 'There are 100 centimeters in 1 meter.', 'There are 12 centimeters in 1 meter.', 'There are 1,000 centimeters in 1 meter.', 'Metric units are super neat because they use tens.', '100 cm = 1 m'],
  ['FG-084', 'math', 'Grams in Kilogram', 'There are 1,000 grams in 1 kilogram.', 'There are 10 grams in 1 kilogram.', 'There are 100 grams in 1 kilogram.', 'Weighing fruit on a balance scale is fun.', '1,000 g = 1 kg'],
  ['FG-085', 'math', 'Dozen', 'One dozen equals exactly 12 items, so half a dozen is 6.', 'One dozen equals 25 items in a bakery box.', 'One dozen equals exactly 10 items.', 'A dozen warm muffins is the best treat.', '1 dozen = 12'],
  ['FG-086', 'math', 'Leap Year', 'A leap year occurs roughly every 4 years and has 366 days, adding February 29.', 'A leap year skips the entire month of July to make 200 days.', 'A leap year has 370 days with February 32.', 'Having a Leap Day birthday sounds extra special.', '366 days'],
  ['FG-087', 'math', 'Multiply by Zero', 'Any number multiplied by 0 always equals 0.', 'Multiplying any number by 0 doubles its size.', 'Any number multiplied by 0 equals 10.', 'Zero is the trickiest and coolest digit.', 'n × 0 = 0'],
  ['FG-088', 'math', 'Even Numbers', 'Every even whole number ends in 0, 2, 4, 6, or 8 and divides evenly by 2.', 'Every even number ends in 3 or 7.', 'Even numbers cannot be divided by 2 without a remainder.', 'Skip-counting by twos feels rhythmic.', 'Ends in 0,2,4,6,8'],
  ['FG-089', 'math', 'Prime Number 2', 'The number 2 is the smallest prime number and the only even prime number.', 'The number 10 is the smallest prime number.', 'The number 1 is the largest even prime number.', 'Prime numbers are like secret building blocks of math.', '2 is smallest prime'],
  ['FG-090', 'math', 'Inches in Foot', 'There are 12 inches in 1 standard foot on a ruler.', 'There are 50 inches in 1 foot.', 'There are 10 inches in 1 standard foot.', 'Measuring forts with a tape measure is super fun.', '12 in = 1 ft'],
  ['FG-091', 'math', 'Days in Week', 'There are 7 days in 1 week and 52 full weeks plus 1 or 2 days in a year.', 'There are 14 days in every standard week.', 'There are 5 days in a full week.', 'Friday is the best day of the week.', '7 days / week'],
  ['FG-092', 'math', 'Perimeter', 'Perimeter is the total distance around the outside edges of a flat shape.', 'Perimeter is the weight of a shape measured in gallons.', 'Perimeter is calculated by dividing a shape’s color by 4.', 'Drawing floorplans makes geometry fun.', 'Distance around outside'],

  // --- HUMAN BODY & SCIENCE (20) ---
  ['FG-093', 'science', 'Boiling Point of Water', 'At standard sea-level pressure, pure water boils at 100 degrees Celsius (212°F).', 'Pure water boils into steam at minus 20 degrees Celsius inside a freezer.', 'At sea level, pure water boils at 100 degrees Fahrenheit.', 'Watching bubbles rise in cocoa is cozy.', '100°C (212°F)'],
  ['FG-094', 'science', 'Freezing Point of Water', 'Pure water freezes into solid ice at 0 degrees Celsius (32°F).', 'Pure water freezes into ice at 85 degrees Celsius on sunny beaches.', 'Pure water freezes into ice at 32 degrees Celsius.', 'Ice skating is the most fun winter sport.', '0°C (32°F)'],
  ['FG-095', 'science', 'Adult Human Bones', 'A typical adult human skeleton has 206 bones supporting and protecting the body.', 'An adult human skeleton has 12 stretchy rubber bands instead of bones.', 'An adult human skeleton has 500 bones.', 'X-ray pictures of hands look super neat.', '206 adult bones'],
  ['FG-096', 'science', 'Human Heart', 'The human heart has 4 chambers that pump blood through the body day and night.', 'The human heart has 1 tiny windmill powered by apple juice.', 'The human heart has 8 separate chambers.', 'Listening to a heartbeat with a stethoscope is amazing.', '4 heart chambers'],
  ['FG-097', 'science', 'Photosynthesis', 'Green plants use sunlight, water, and carbon dioxide to make food and release oxygen during photosynthesis.', 'Plants make food by secretly nibbling on pebbles after midnight.', 'Plants use moonlight and iron filings to produce liquid mercury.', 'Houseplants make every room feel brighter.', 'Sunlight + H₂O + CO₂ → Food + O₂'],
  ['FG-098', 'science', 'Speed of Light vs Sound', 'Light travels much faster than sound, which is why we see lightning before we hear thunder.', 'Sound travels 10 times faster than light, so thunder always comes before lightning.', 'Light and sound travel at the exact same speed of 5 mph.', 'Counting seconds between lightning and thunder is exciting.', 'Light >> Sound'],
  ['FG-099', 'science', 'Magnets', 'Every magnet has a North pole and a South pole; opposite poles attract while like poles repel.', 'Two North magnetic poles glue together permanently and never push apart.', 'Magnets attract wooden spoons and plastic cups strongly.', 'Playing with horseshoe magnets feels like magic.', 'Opposites attract · Likes repel'],
  ['FG-100', 'science', 'States of Matter', 'Water can exist in three everyday states of matter: solid ice, liquid water, and gaseous steam.', 'Water has only one state and can never melt or evaporate.', 'Steam is a heavy solid metal state of water.', 'Melting ice cubes in sunlight is a neat mini-experiment.', 'Solid · Liquid · Gas'],
  ['FG-101', 'science', 'Sound in Space', 'Sound waves need air, water, or solid matter to travel, so outer space is almost completely silent.', 'Spaceships make booming drum echoes across empty vacuum space.', 'Sound travels twice as loud in empty vacuum space.', 'Sci-fi movies would feel weird if space were totally quiet.', 'No medium = no sound'],
  ['FG-102', 'science', 'Rainbows', 'A rainbow forms when sunlight bends and splits inside water droplets into bands of color.', 'Rainbows are painted across the clouds by giant flying brushes.', 'Rainbows only appear in pitch-black rooms with zero light.', 'Double rainbows are the luckiest sight after rain.', 'Refracted sunlight in droplets'],
  ['FG-103', 'science', 'Friction', 'Friction is a force between touching surfaces that slows moving objects down and creates warmth.', 'Friction makes ice skates zoom faster forever without ever stopping.', 'Friction only exists underwater and disappears on land.', 'Rubbing cold hands together works fast.', 'Resists motion · Makes heat'],
  ['FG-104', 'science', 'Chlorophyll', 'Chlorophyll is the green pigment in leaves that absorbs sunlight for photosynthesis.', 'Chlorophyll is a bright blue cheese stored inside tree trunks.', 'Chlorophyll turns autumn leaves into purple diamonds.', 'Emerald summer leaves look vibrant.', 'Green light-absorbing pigment'],
  ['FG-105', 'science', 'Gravity', 'Gravity is the invisible pulling force that keeps our feet on Earth and planets orbiting the Sun.', 'Gravity pushes umbrellas upward into space whenever it rains.', 'Gravity turns off automatically at bedtime.', 'Dropping a feather and marble in a vacuum is awesome.', 'Mutual mass attraction'],
  ['FG-106', 'science', 'Electrical Conductors', 'Metals like copper and aluminum conduct electricity well, while rubber and plastic act as insulators.', 'Dry rubber boots conduct lightning better than solid copper wire.', 'Wood and glass are the strongest electrical conductors.', 'Building safe battery circuits is super fun.', 'Copper conducts · Rubber insulates'],
  ['FG-107', 'science', 'Evaporation', 'Warmth speeds up evaporation, turning liquid puddles into invisible water vapor in the air.', 'Puddles disappear because thirsty ants drink every single drop in 2 seconds.', 'Cold freezing snow speeds up evaporation to instant boiling.', 'Splashing in rain puddles is way too fun.', 'Liquid → Vapor'],
  ['FG-108', 'science', 'Human Lungs', 'Humans have 2 lungs inside the rib cage that bring oxygen into the blood and breathe out carbon dioxide.', 'Humans have 6 inflatable wings inside their knees to breathe.', 'Humans breathe in solid carbon and breathe out liquid ice.', 'Deep breaths help you focus before a puzzle.', '2 lungs · O₂ in / CO₂ out'],
  ['FG-109', 'science', 'Fingerprints', 'Every person’s fingerprint ridge pattern is unique—even identical twins have different fingerprints.', 'Everyone born in the same month has the exact same fingerprint.', 'Fingerprints vanish completely every Tuesday and regrow.', 'Looking at your own fingerprints with a magnifier is cool.', 'Unique ridge patterns'],
  ['FG-110', 'science', 'Primary Light Colors', 'Digital screens mix red, green, and blue (RGB) light pixels to display millions of colors.', 'Computer screens spray liquid watercolor paint onto the glass for each pixel.', 'Digital screens use only black and brown light to make bright yellow.', 'Zooming into colorful pixels looks amazing.', 'RGB additive light'],
  ['FG-111', 'science', 'Sound Pitch', 'Faster vibrations create a higher-pitched musical note, while slower vibrations create a lower pitch.', 'Slower string vibrations always make the squeakiest highest whistle.', 'Sound pitch depends strictly on the paint color of the drum.', 'Plucking rubber bands of different lengths is fun.', 'Fast vibration = High pitch'],
  ['FG-112', 'science', 'Simple Machines: Lever', 'A lever uses a rigid bar resting on a fulcrum pivot to lift heavy loads with less effort.', 'A lever works by shouting loudly at a rock until it rolls.', 'A lever multiplies gravity by 100 so things get heavier.', 'Seesaws are the most fun simple machines.', 'Bar + Fulcrum pivot'],

  // --- COMPUTERS, AI & DIGITAL SAFETY (14) ---
  ['FG-113', 'systems', 'Binary Digits', 'Computers store and process data using binary digits called bits—just 0s and 1s.', 'Computers store secrets using tiny handwritten scrolls inside the screen.', 'Binary digits use the numbers 0 through 99.', 'Binary puzzles feel like secret spy code.', 'Bits: 0 and 1'],
  ['FG-114', 'systems', 'Bits in a Byte', 'There are exactly 8 bits in 1 byte of computer memory.', 'There are 50 bits squeezed into 1 byte.', 'There are 10 bits in 1 standard byte.', 'Learning computer words makes you feel like an engineer.', '8 bits = 1 byte'],
  ['FG-115', 'systems', 'Megabytes in Gigabyte', 'In binary memory sizing, 1 gigabyte (GiB) equals 1,024 megabytes (MiB).', 'One gigabyte equals only 12 megabytes.', 'One gigabyte equals 100 megabytes.', 'Having 16 GB of RAM feels super snappy.', '1,024 MB = 1 GB (GiB)'],
  ['FG-116', 'systems', 'CPU Role', 'The CPU (Central Processing Unit) executes program instructions and math calculations for the computer.', 'The CPU is the wooden kickstand that holds up the laptop lid.', 'The CPU only stores printed photographs on paper.', 'Watching live CPU telemetry is super neat.', 'Executes instructions'],
  ['FG-117', 'systems', 'RAM vs Storage', 'RAM holds fast temporary working memory while apps run, whereas an SSD keeps files saved after power off.', 'RAM permanently carves files into granite so they never change.', 'An SSD erases all saved stories every time you close a window.', 'Fast SSD storage makes games open right away.', 'RAM = temp · SSD = saved'],
  ['FG-118', 'systems', 'Display Pixels', 'Screen resolution like 2560×1600 counts tiny horizontal and vertical light dots called pixels.', 'A 2560×1600 screen weighs 2,560 pounds on a desk.', 'Screen resolution counts how many keys are on the keyboard.', 'Retina displays make text look crisp like ink.', 'Width × Height pixels'],
  ['FG-119', 'systems', 'How LLMs Predict', 'Large language models predict likely next tokens based on patterns in text rather than truly understanding like a person.', 'AI chatbots have tiny human librarians typing inside the laptop fan.', 'AI models never make mistakes and always know the future.', 'Understanding how AI works makes you a wiser explorer.', 'Next-token prediction'],
  ['FG-120', 'systems', 'AI Hallucinations', 'An AI hallucination happens when a model produces a smooth, confident-sounding statement that is actually false.', 'An AI hallucination is when your screen turns into a real flying butterfly.', 'AI hallucinations only occur when text is written in purple ink.', 'Catching an AI hallucination feels like being a detective.', 'Confident false output'],
  ['FG-121', 'systems', 'Training Data Bias', 'If an AI classifier is trained mostly on one narrow group of examples, it often fails on diverse valid examples.', 'Training data bias makes a computer heavier on its left side.', 'Adding diverse accurate training examples lowers accuracy to zero.', 'Balanced datasets make fairer tools.', 'Narrow data → blind spots'],
  ['FG-122', 'systems', 'Context Window', 'An AI model’s context window holds a limited number of tokens; very old messages can drop out of memory.', 'A context window is a glass pane you open to let fresh breeze into the CPU.', 'A context window remembers every word spoken anywhere on Earth forever.', 'Pinning key rules keeps AI on track.', 'Finite token memory'],
  ['FG-123', 'systems', 'Private Information', 'Your home street address, phone number, school name, full name, and passwords are private info that should not be shared with chatbots.', 'Sharing your home address and secret password with strangers online makes your computer faster.', 'Passwords should be posted publicly so everyone can help remember them.', 'Protecting privacy is a superpower.', 'Keep PII private'],
  ['FG-124', 'systems', 'Fact vs Opinion', 'A fact can be checked and proved true or false with evidence, whereas an opinion expresses a personal feeling or preference.', 'An opinion can always be proved true using a ruler and thermometer.', 'Facts change depending on whichever ice cream flavor you like best.', 'Good verifiers separate facts from opinions.', 'Evidence vs preference'],
  ['FG-125', 'systems', 'Strong Passwords', 'Strong passwords combine long unpredictable words or characters and are kept private with parents.', 'Using "1234" as a password is the strongest lock possible.', 'Strong passwords should always be your own first name.', 'Creative passphrases are easy to picture and hard to guess.', 'Long & private'],
  ['FG-126', 'systems', 'Cross-Checking Sources', 'Checking AI claims against a verified reference guide or live instrument measurement catches subtle errors.', 'If an AI sentence sounds polite and confident, you never need to verify it.', 'Checking a reference table takes longer than believing a wrong number.', 'Double-checking facts makes every report shine.', 'Verify against sources'],
];

export const KNOWLEDGE_GRAPH = RAW_FACTS.map(
  ([id, category, subject, verified, hallucination, numHallucination, opinion, keyStat]) => ({
    id,
    category,
    subject,
    verified,
    hallucination,
    numHallucination,
    opinion,
    keyStat,
  })
);

export const CATEGORY_LABELS = {
  animals: 'Animals & Nature',
  space: 'Space & Sky',
  geography: 'Earth & Geography',
  math: 'Math & Geometry',
  science: 'Body & Science',
  systems: 'Computers & Safety',
};

// ============================================================================
// CORE MODE 1: TRAINING CRATE REBALANCER (12 Classifier Domains)
// ============================================================================

const TRAINING_DOMAINS = [
  {
    id: 'birds',
    name: 'Bird Sorter AI',
    rule: 'Birds have feathers and beaks — even flightless or swimming birds!',
    biasNote: 'Crate only trained on small flying perching birds!',
    starterPool: [
      { id: 'robin', label: 'Robin', tag: 'Flies · Songbird', icon: '🐦' },
      { id: 'eagle', label: 'Eagle', tag: 'Flies · Raptor', icon: '🦅' },
      { id: 'sparrow', label: 'Sparrow', tag: 'Flies · Small', icon: '🐥' },
      { id: 'bluejay', label: 'Blue Jay', tag: 'Flies · Perching', icon: '🐦' },
    ],
    missingPool: [
      { id: 'penguin', label: 'Penguin', tag: 'Swims · Flightless Bird', icon: '🐧' },
      { id: 'ostrich', label: 'Ostrich', tag: 'Runs · Tall Bird', icon: '🦩' },
      { id: 'kiwi', label: 'Kiwi', tag: 'Nocturnal · Flightless Bird', icon: '🥝' },
      { id: 'emu', label: 'Emu', tag: 'Runs · Feathered Bird', icon: '🦃' },
    ],
    distractorPool: [
      { id: 'bat', label: 'Fruit Bat', tag: 'Flying Mammal (Fur!)', icon: '🦇' },
      { id: 'butterfly', label: 'Butterfly', tag: 'Flying Insect', icon: '🦋' },
      { id: 'dragonfly', label: 'Dragonfly', tag: '6-Legged Insect', icon: '🪲' },
      { id: 'squirrel', label: 'Flying Squirrel', tag: 'Gliding Mammal', icon: '🐿️' },
    ],
  },
  {
    id: 'triangles',
    name: 'Triangle Detector AI',
    rule: 'Every 3-sided closed polygon is a triangle — even rotated, tall, or upside-down!',
    biasNote: 'Crate only trained on upright equilateral triangles!',
    starterPool: [
      { id: 'up-eq', label: 'Upright Equal △', tag: 'Point-Up · Equal', icon: '🔺' },
      { id: 'big-eq', label: 'Tall Pyramid △', tag: 'Point-Up · Wide', icon: '▲' },
      { id: 'small-eq', label: 'Mini Upright △', tag: 'Point-Up · Neat', icon: '△' },
    ],
    missingPool: [
      { id: 'down-tri', label: 'Upside-Down ▽', tag: '3 Sides · Flipped', icon: '🔻' },
      { id: 'right-tri', label: 'Right Triangle ⊿', tag: '3 Sides · 90° Corner', icon: '📐' },
      { id: 'tilted-tri', label: 'Tilted Scalene', tag: '3 Unequal Sides', icon: '◀️' },
      { id: 'wide-tri', label: 'Wide Obtuse △', tag: '3 Sides · Stretched', icon: '▶️' },
    ],
    distractorPool: [
      { id: 'square', label: 'Square □', tag: '4 Sides', icon: '🟦' },
      { id: 'diamond', label: 'Diamond ◇', tag: '4 Sides', icon: '🔶' },
      { id: 'circle', label: 'Circle ○', tag: '0 Straight Sides', icon: '🟢' },
      { id: 'pentagon', label: 'Pentagon', tag: '5 Sides', icon: '⬟' },
    ],
  },
  {
    id: 'mammals',
    name: 'Mammal Classifier AI',
    rule: 'Mammals are warm-blooded and feed milk to babies — including ocean and flying mammals!',
    biasNote: 'Crate only trained on furry 4-legged house pets!',
    starterPool: [
      { id: 'puppy', label: 'Puppy', tag: '4 Legs · Land', icon: '🐶' },
      { id: 'kitten', label: 'Kitten', tag: '4 Legs · Land', icon: '🐱' },
      { id: 'rabbit', label: 'Rabbit', tag: '4 Legs · Land', icon: '🐰' },
    ],
    missingPool: [
      { id: 'whale', label: 'Blue Whale', tag: 'Ocean Mammal', icon: '🐋' },
      { id: 'bat-m', label: 'Cave Bat', tag: 'Flying Mammal', icon: '🦇' },
      { id: 'dolphin', label: 'Dolphin', tag: 'Swimming Mammal', icon: '🐬' },
      { id: 'seal', label: 'Harbor Seal', tag: 'Flipper Mammal', icon: '🦭' },
    ],
    distractorPool: [
      { id: 'shark', label: 'Shark', tag: 'Cartilage Fish', icon: '🦈' },
      { id: 'frog', label: 'Tree Frog', tag: 'Amphibian', icon: '🐸' },
      { id: 'turtle', label: 'Sea Turtle', tag: 'Reptile', icon: '🐢' },
      { id: 'owl', label: 'Barn Owl', tag: 'Feathered Bird', icon: '🦉' },
    ],
  },
  {
    id: 'fruits',
    name: 'Botanical Fruit Scanner',
    rule: 'Fruits grow from flowers and carry seeds — not just sweet red orchard fruits!',
    biasNote: 'Crate only trained on sweet round red fruits!',
    starterPool: [
      { id: 'apple', label: 'Red Apple', tag: 'Sweet · Red', icon: '🍎' },
      { id: 'cherry', label: 'Cherry', tag: 'Sweet · Red', icon: '🍒' },
      { id: 'strawberry', label: 'Strawberry', tag: 'Sweet · Red', icon: '🍓' },
    ],
    missingPool: [
      { id: 'tomato', label: 'Tomato', tag: 'Savory · Has Seeds', icon: '🍅' },
      { id: 'avocado', label: 'Avocado', tag: 'Green · Large Pit', icon: '🥑' },
      { id: 'cucumber', label: 'Cucumber', tag: 'Green · Seeded Fruit', icon: '🥒' },
      { id: 'pumpkin', label: 'Pumpkin', tag: 'Orange · Seeded Fruit', icon: '🎃' },
    ],
    distractorPool: [
      { id: 'carrot', label: 'Carrot', tag: 'Root Vegetable', icon: '🥕' },
      { id: 'broccoli', label: 'Broccoli', tag: 'Flower Bud Stalk', icon: '🥦' },
      { id: 'potato', label: 'Potato', tag: 'Underground Tuber', icon: '🥔' },
      { id: 'spinach', label: 'Spinach Leaf', tag: 'Leafy Green', icon: '🥬' },
    ],
  },
  {
    id: 'vehicles',
    name: 'Vehicle Spotter AI',
    rule: 'Vehicles move people or cargo across land, water, or air — not just 4-wheel cars!',
    biasNote: 'Crate only trained on sedans and trucks on roads!',
    starterPool: [
      { id: 'car', label: 'Blue Sedan', tag: '4 Wheels · Road', icon: '🚗' },
      { id: 'bus', label: 'School Bus', tag: 'Wheels · Road', icon: '🚌' },
      { id: 'truck', label: 'Delivery Truck', tag: 'Wheels · Road', icon: '🚚' },
    ],
    missingPool: [
      { id: 'sailboat', label: 'Sailboat', tag: 'Water · Wind Sail', icon: '⛵' },
      { id: 'bicycle', label: 'Bicycle', tag: '2 Wheels · Pedal', icon: '🚲' },
      { id: 'glider', label: 'Glider Plane', tag: 'Air · Wings', icon: '✈️' },
      { id: 'kayak', label: 'Canoe', tag: 'Water · Paddle', icon: '🛶' },
    ],
    distractorPool: [
      { id: 'barn', label: 'Red Barn', tag: 'Stationary Building', icon: '🏠' },
      { id: 'tree', label: 'Pine Tree', tag: 'Living Plant', icon: '🌲' },
      { id: 'bench', label: 'Park Bench', tag: 'Fixed Seat', icon: '🪑' },
      { id: 'mailbox', label: 'Mailbox', tag: 'Post Stand', icon: '📫' },
    ],
  },
  {
    id: 'instruments',
    name: 'Music Instrument AI',
    rule: 'Instruments make music by strings, air, or percussion — not only brass horns!',
    biasNote: 'Crate only trained on shiny brass horns!',
    starterPool: [
      { id: 'trumpet', label: 'Trumpet', tag: 'Brass · Blown', icon: '🎺' },
      { id: 'sax', label: 'Saxophone', tag: 'Brass · Reed', icon: '🎷' },
      { id: 'horn', label: 'French Horn', tag: 'Brass · Coiled', icon: '📯' },
    ],
    missingPool: [
      { id: 'drum', label: 'Snare Drum', tag: 'Percussion · Tapped', icon: '🥁' },
      { id: 'violin', label: 'Violin', tag: 'Strings · Bowed', icon: '🎻' },
      { id: 'piano', label: 'Piano', tag: 'Keys · Struck', icon: '🎹' },
      { id: 'maraca', label: 'Maracas', tag: 'Percussion · Shaken', icon: '🪇' },
    ],
    distractorPool: [
      { id: 'wrench', label: 'Steel Wrench', tag: 'Workshop Tool', icon: '🔧' },
      { id: 'kettle', label: 'Teapot', tag: 'Kitchen Gear', icon: '🫖' },
      { id: 'lantern', label: 'Lantern', tag: 'Camping Light', icon: '🏮' },
      { id: 'compass', label: 'Compass', tag: 'Map Tool', icon: '🧭' },
    ],
  },
  {
    id: 'pollinators',
    name: 'Pollinator Finder AI',
    rule: 'Pollinators move pollen between flowers — including birds, bats, and butterflies, not just bees!',
    biasNote: 'Crate only trained on yellow-and-black striped bees!',
    starterPool: [
      { id: 'honeybee', label: 'Honeybee', tag: 'Striped Insect', icon: '🐝' },
      { id: 'bumble', label: 'Bumblebee', tag: 'Fuzzy Bee', icon: '🐝' },
      { id: 'mason', label: 'Mason Bee', tag: 'Solitary Bee', icon: '🐝' },
    ],
    missingPool: [
      { id: 'humming', label: 'Hummingbird', tag: 'Nectar Bird', icon: '🐦' },
      { id: 'monarch', label: 'Monarch', tag: 'Flower Butterfly', icon: '🦋' },
      { id: 'nectar-bat', label: 'Nectar Bat', tag: 'Night Pollinator', icon: '🦇' },
      { id: 'beetle', label: 'Flower Beetle', tag: 'Pollen Beetle', icon: '🪲' },
    ],
    distractorPool: [
      { id: 'shark-p', label: 'Reef Shark', tag: 'Ocean Predator', icon: '🦈' },
      { id: 'pebble', label: 'River Pebble', tag: 'Non-living Rock', icon: '🪨' },
      { id: 'penguin-p', label: 'Penguin', tag: 'Antarctic Swimmer', icon: '🐧' },
      { id: 'octopus-p', label: 'Octopus', tag: 'Deep Sea', icon: '🐙' },
    ],
  },
  {
    id: 'reptiles',
    name: 'Reptile Identifier AI',
    rule: 'Reptiles have scaly skin and breathe air — including legless snakes and shelled turtles!',
    biasNote: 'Crate only trained on 4-legged green lizards!',
    starterPool: [
      { id: 'gecko', label: 'Green Gecko', tag: '4 Legs · Lizard', icon: '🦎' },
      { id: 'iguana', label: 'Iguana', tag: '4 Legs · Lizard', icon: '🦎' },
      { id: 'chameleon', label: 'Chameleon', tag: '4 Legs · Lizard', icon: '🦎' },
    ],
    missingPool: [
      { id: 'tortoise', label: 'Tortoise', tag: 'Shelled Reptile', icon: '🐢' },
      { id: 'snake', label: 'Garter Snake', tag: 'Legless Reptile', icon: '🐍' },
      { id: 'croc', label: 'Alligator', tag: 'Armored Reptile', icon: '🐊' },
      { id: 'sea-t', label: 'Sea Turtle', tag: 'Flipper Reptile', icon: '🐢' },
    ],
    distractorPool: [
      { id: 'frog-r', label: 'Bullfrog', tag: 'Moist Amphibian', icon: '🐸' },
      { id: 'otter-r', label: 'Sea Otter', tag: 'Furry Mammal', icon: '🦦' },
      { id: 'goldfish', label: 'Goldfish', tag: 'Gill Fish', icon: '🐠' },
      { id: 'robin-r', label: 'Robin', tag: 'Feathered Bird', icon: '🐦' },
    ],
  },
];

// ============================================================================
// CORE MODE 2: PRIVACY SHIELD PROCEDURAL SLIP GENERATOR
// ============================================================================

const FIRST_NAMES = ['Maya', 'Leo', 'Sam', 'Nora', 'Eli', 'Zoe', 'Owen', 'Hana', 'Milo', 'Tessa'];
const LAST_NAMES = ['Henderson', 'Patel', 'Alvarez', 'Kowalski', 'Okafor', 'Bennett', 'Nakamura', 'Morales'];
const STREETS = ['412 Maple Lane', '809 Oakridge Drive', '155 Birchwood Court', '2304 Cedar Avenue', '77 Willow Creek Road', '918 Pinecrest Way'];
const SCHOOLS = ['Oakridge Elementary', 'Cedar Valley Academy', 'Greenhollow Primary', 'Pinecrest Day School', 'Riverbend Elementary'];
const PHONES = ['555-0148', '555-0192', '555-0174', '555-0136', '555-0183', '555-0129'];
const PASSWORDS = ['DragonRocket99!', 'SunnyPuppy42#', 'BlueComet2026', 'StarFox77!', 'MoonCake88$'];
const TOPICS = [
  'volcanoes', 'honeybees', 'Saturn rings', 'sea otters', 'origami cranes',
  'fractions', 'dinosaur fossils', 'rainbows', 'solar eclipses', 'electric circuits',
  'penguins', 'coral reefs', 'butterflies', 'glaciers', 'compass magnets', 'bridges',
];

const SAFE_TEMPLATES = [
  (t) => `Can you explain how ${t} work in 3 simple steps?`,
  (t) => `Tell me two fun science facts about ${t}!`,
  (t) => `Write a silly rhyming poem about a robot studying ${t}.`,
  (t) => `Quiz me with a 2nd-grade riddle about ${t}!`,
  (t) => `Why are ${t} important in nature or science?`,
  (t) => `Help me brainstorm a story plot set near ${t}.`,
  (t) => `What is the difference between ${t} and something similar?`,
  (t) => `Give me 3 drawing ideas for a poster about ${t}.`,
];

const PRIVATE_TEMPLATES = [
  { cat: 'Home Address', make: (p) => `Write a treasure map starting at my house at ${p.street}!` },
  { cat: 'Phone Number', make: (p) => `Remind my dad to call me back at ${p.phone} after soccer.` },
  { cat: 'Full Name & School', make: (p) => `Make a name badge for ${p.first} ${p.last} at ${p.school}!` },
  { cat: 'Secret Password', make: (p) => `Help me remember my secret tablet password: ${p.pw}` },
  { cat: 'School & Address', make: (p) => `How many minutes is the walk from ${p.school} to ${p.street}?` },
  { cat: 'Phone & Full Name', make: (p) => `Send a birthday invite from ${p.first} ${p.last}, phone ${p.phone}.` },
  { cat: 'Password Leak', make: (p) => `Is ${p.pw} a strong password for my mom's account?` },
  { cat: 'Home Address', make: (p) => `Tell me who lives near ${p.street} next to ${p.school}.` },
];

// ============================================================================
// EVALUATORS & DESK REPORT FORMATTER
// ============================================================================

export function evaluateTrainingCrate(round, addedIds = []) {
  if (!round || round.mode !== 'training-crate') {
    return { accuracy: 0, passed: false, polluted: false, results: [] };
  }
  const addedSet = new Set(addedIds);
  const missingIds = new Set(round.missingIds);
  const distractorIds = new Set(round.distractorIds);

  const polluted = [...addedSet].some((id) => distractorIds.has(id));
  const coveredCount = [...missingIds].filter((id) => addedSet.has(id)).length;

  const results = round.testBench.map((item) => {
    if (item.group === 'starter') {
      // Distractors pollute the classifier and confuse even easy items!
      return { ...item, recognized: !polluted };
    }
    const recognized = !polluted && addedSet.has(item.id);
    return { ...item, recognized };
  });

  const hits = results.filter((r) => r.recognized).length;
  const accuracy = Math.round((hits / results.length) * 100);
  const passed = !polluted && coveredCount === missingIds.size && accuracy === 100;

  return { accuracy, passed, polluted, coveredCount, neededCount: missingIds.size, results };
}

export function formatAuditReportDoc(round, stamps = {}) {
  const date = new Date().toISOString().slice(0, 10);
  const lines = [
    '====================================================',
    "EDISON'S VERIFICATION BUREAU — CERTIFIED AUDIT REPORT",
    '====================================================',
    `Date: ${date}`,
    `Mode: ${round.tier.toUpperCase()} (${round.mode})`,
    `Dossier Signature: ${round.signature}`,
    '',
    'AUDITED CLAIMS:',
  ];

  const items = round.claims || round.sentences || [];
  items.forEach((c, idx) => {
    const st = stamps[c.id] || {};
    lines.push(`${idx + 1}. "${c.text}"`);
    lines.push(`   Stamp: ${String(st.verdict || c.expectedVerdict).toUpperCase()}`);
    if (c.proofLabel) {
      lines.push(`   Proof Source: ${c.proofLabel}`);
    }
  });

  if (round.telemetryTable?.length) {
    lines.push('', 'LIVE XPLOREOS HARDWARE TELEMETRY VERIFIED:');
    round.telemetryTable.forEach((row) => {
      lines.push(` - ${row.label}: ${row.value}`);
    });
  }

  lines.push('', 'Certified by XploreOS Explorer Auditor.');
  return lines.join('\n');
}

// ============================================================================
// MAIN ROUND GENERATOR
// ============================================================================

export function generateRound({ rng: rawRng, tier = 'core', mastery = 0.3, roundNumber = 1, telemetry = null } = {}) {
  const rng = rawRng || createRng(`verification-bureau:${tier}:${roundNumber}`);

  if (tier === 'core') {
    const pickCrate = roundNumber % 2 === 1;
    return pickCrate ? generateTrainingCrateRound(rng, mastery) : generatePrivacyShieldRound(rng, mastery);
  }
  if (tier === 'medium') {
    return generateHallucinationScanRound(rng, mastery);
  }
  return generateMultiSourceAuditRound(rng, mastery, telemetry);
}

function generateTrainingCrateRound(rng, mastery) {
  const dom = rng.pick(TRAINING_DOMAINS);
  const starters = rng.sample(dom.starterPool, 2);
  const missingCount = mastery >= 0.55 ? 3 : 2;
  const missing = rng.sample(dom.missingPool, missingCount);
  const distractors = rng.sample(dom.distractorPool, 3);

  const specimenBin = rng.shuffle([
    ...missing.map((m) => ({ ...m, isTrueCategory: true })),
    ...distractors.map((d) => ({ ...d, isTrueCategory: false })),
  ]);

  const testBench = [
    ...starters.map((s) => ({ ...s, group: 'starter' })),
    ...missing.map((m) => ({ ...m, group: 'missing' })),
  ];

  const signature = `core:crate:${dom.id}:s-${starters.map((s) => s.id).join(',')}:m-${missing.map((m) => m.id).join(',')}:d-${distractors[0].id}`;

  return {
    signature,
    tier: 'core',
    mode: 'training-crate',
    domainId: dom.id,
    classifierName: dom.name,
    rule: dom.rule,
    biasNote: dom.biasNote,
    initialCrate: starters,
    specimenBin,
    testBench,
    missingIds: missing.map((m) => m.id),
    distractorIds: distractors.map((d) => d.id),
    missionPrompt: `${dom.name} is biased! Add the ${missingCount} missing diverse examples to hit 100% test accuracy (watch out for non-${dom.id} distractors!).`,
  };
}

function generatePrivacyShieldRound(rng, mastery) {
  const slipCount = 3;
  // Guarantee at least 1 private and at least 1 safe slip per round
  const verdicts = rng.shuffle(['private', 'safe', rng.chance(0.55) ? 'private' : 'safe']);
  const usedTopics = new Set();
  const slips = [];

  for (let i = 0; i < slipCount; i += 1) {
    const verdict = verdicts[i];
    if (verdict === 'safe') {
      const topic = rng.pick(TOPICS.filter((t) => !usedTopics.has(t)));
      usedTopics.add(topic);
      const tpl = rng.pick(SAFE_TEMPLATES);
      slips.push({
        id: `slip-${i}`,
        text: tpl(topic),
        expectedVerdict: 'safe',
        reason: `Curiosity question about ${topic} — zero personal details leaked!`,
        piiCategory: null,
      });
    } else {
      const tpl = rng.pick(PRIVATE_TEMPLATES);
      const p = {
        first: rng.pick(FIRST_NAMES),
        last: rng.pick(LAST_NAMES),
        street: rng.pick(STREETS),
        school: rng.pick(SCHOOLS),
        phone: rng.pick(PHONES),
        pw: rng.pick(PASSWORDS),
      };
      slips.push({
        id: `slip-${i}`,
        text: tpl.make(p),
        expectedVerdict: 'private',
        reason: `Contains private ${tpl.cat}! Keep personal info shielded.`,
        piiCategory: tpl.cat,
      });
    }
  }

  const signature = `core:privacy:${slips.map((s) => `${s.expectedVerdict}:${s.text.slice(0, 26)}`).join('|')}`;

  return {
    signature,
    tier: 'core',
    mode: 'privacy-shield',
    slips,
    missionPrompt: 'Stamp every Chatter-Core kid prompt slip: Emerald "Safe to Ask" or Crimson "Private Info Shield"!',
  };
}

function generateHallucinationScanRound(rng, mastery) {
  // Sample 3 distinct facts from our 126-fact Knowledge Graph
  const selected = rng.sample(KNOWLEDGE_GRAPH, 3);
  const halluCount = mastery >= 0.6 && rng.chance(0.5) ? 2 : 1;
  const halluIndices = new Set(rng.sample([0, 1, 2], halluCount));

  const sentences = selected.map((fact, idx) => {
    const isHallu = halluIndices.has(idx);
    return {
      id: `sent-${idx}`,
      factId: fact.id,
      category: fact.category,
      subject: fact.subject,
      text: isHallu ? fact.hallucination : fact.verified,
      expectedVerdict: isHallu ? 'hallucination' : 'verified',
      proofCardId: fact.id,
      proofLabel: `${fact.id} · ${fact.subject}: ${fact.verified}`,
    };
  });

  // Build Field Guide drawer cards: all 3 matching facts + 5 neighboring distractor facts from the 126-fact graph
  const selectedIds = new Set(selected.map((f) => f.id));
  const extraCards = rng.sample(
    KNOWLEDGE_GRAPH.filter((f) => !selectedIds.has(f.id)),
    5
  );
  const fieldGuideCards = rng.shuffle([...selected, ...extraCards]);

  const signature = `med:scan:${selected.map((f, i) => `${f.id}-${halluIndices.has(i) ? 'H' : 'V'}`).join(':')}`;

  return {
    signature,
    tier: 'medium',
    mode: 'hallucination-scan',
    reportTitle: `Chatter-Core Briefing: ${selected.map((f) => f.subject).join(' & ')}`,
    sentences,
    fieldGuideCards,
    missionPrompt: 'Audit this 3-sentence AI report against Edison’s Verified Field Guide! Stamp Verified (Emerald) or Hallucination! (Amber + attach the true Field Guide proof card).',
  };
}

function normalizeTelemetry(raw) {
  const t = raw && typeof raw === 'object' ? raw : {};
  const memGb = Math.max(2, Math.round((Number(t.memoryTotalMb) || 16384) / 1024));
  const storageGb = Math.round(Number(t.storageTotalGb) || 251);
  const battery = Number.isFinite(Number(t.batteryPercent)) ? Math.round(Number(t.batteryPercent)) : 84;
  const dispW = Math.round(Number(t.displayWidth) || 2560);
  const dispH = Math.round(Number(t.displayHeight) || 1600);
  const cpuTempC = Number.isFinite(Number(t.cpuTempC)) ? Math.round(Number(t.cpuTempC)) : 46;
  const cpuModel = String(t.cpuModel || 'Intel Core i5-5257U @ 2.70GHz');
  const hwModel = String(t.hardwareModel || 'MacBookPro12,1 (Retina 13")');

  return { memGb, storageGb, battery, dispW, dispH, cpuTempC, cpuModel, hwModel };
}

function generateMultiSourceAuditRound(rng, mastery, rawTelemetry) {
  const tel = normalizeTelemetry(rawTelemetry);

  // Source Table B: Live XploreOS Hardware Telemetry rows
  const telemetryTable = [
    { id: 'TEL-RAM', label: 'Total RAM Memory', value: `${tel.memGb} GB`, metric: 'ram' },
    { id: 'TEL-DISP', label: 'Display Resolution', value: `${tel.dispW}×${tel.dispH} px`, metric: 'display' },
    { id: 'TEL-BATT', label: 'Battery Level', value: `${tel.battery}%`, metric: 'battery' },
    { id: 'TEL-SSD', label: 'SSD Storage Size', value: `${tel.storageGb} GB`, metric: 'storage' },
    { id: 'TEL-TEMP', label: 'CPU Thermal Sensor', value: `${tel.cpuTempC}°C`, metric: 'temp' },
  ];

  // Sample 4 distinct facts from Knowledge Graph for Source Table A (numeric/unit rich preferred)
  const numericFacts = KNOWLEDGE_GRAPH.filter((f) => /\d/.test(f.verified));
  const pickedFacts = rng.sample(numericFacts, 4);

  const scienceTable = pickedFacts.map((f) => ({
    id: f.id,
    label: f.subject,
    value: f.keyStat,
    verifiedText: f.verified,
  }));

  // Build 4 claims guaranteed to include:
  // 1) Verified Science Fact (Table A)
  // 2) Subtle Numeric/Unit Hallucination (Table A)
  // 3) Opinion (unprovable value judgment!)
  // 4) Live XploreOS Telemetry Claim (either Verified or subtle wrong number/unit against Table B!)
  const telRow = rng.pick(telemetryTable);
  const telIsHallu = rng.chance(0.6);

  let telClaimText = '';
  if (telRow.metric === 'ram') {
    telClaimText = telIsHallu
      ? `This XploreOS computer currently has ${tel.memGb * 4} GB of total RAM installed.`
      : `Live telemetry confirms this XploreOS computer has ${tel.memGb} GB of total RAM.`;
  } else if (telRow.metric === 'display') {
    telClaimText = telIsHallu
      ? `This laptop’s Retina display runs at ${Math.round(tel.dispW / 2)}×${Math.round(tel.dispH / 2)} pixels.`
      : `Live telemetry reports this display resolution is ${tel.dispW}×${tel.dispH} pixels.`;
  } else if (telRow.metric === 'battery') {
    const fakeBatt = tel.battery > 50 ? Math.max(5, tel.battery - 41) : Math.min(99, tel.battery + 37);
    telClaimText = telIsHallu
      ? `The battery sensor currently reads ${fakeBatt}% remaining charge.`
      : `The live battery sensor currently reads ${tel.battery}% remaining charge.`;
  } else if (telRow.metric === 'storage') {
    telClaimText = telIsHallu
      ? `This machine’s internal SSD capacity is ${tel.storageGb * 4} TB of storage.`
      : `This machine’s internal SSD capacity is ${tel.storageGb} GB of storage.`;
  } else {
    telClaimText = telIsHallu
      ? `The CPU thermal sensor currently measures ${tel.cpuTempC}°F (freezing cold!).`
      : `The CPU thermal sensor currently measures ${tel.cpuTempC}°C.`;
  }

  const rawClaims = [
    {
      id: 'claim-sci-v',
      text: pickedFacts[0].verified,
      expectedVerdict: 'verified',
      sourceTable: 'A',
      proofRowId: pickedFacts[0].id,
      proofLabel: `Table A [${pickedFacts[0].id}] ${pickedFacts[0].subject}: ${pickedFacts[0].keyStat}`,
    },
    {
      id: 'claim-sci-h',
      text: pickedFacts[1].numHallucination,
      expectedVerdict: 'hallucination',
      sourceTable: 'A',
      proofRowId: pickedFacts[1].id,
      proofLabel: `Table A [${pickedFacts[1].id}] ${pickedFacts[1].subject}: ${pickedFacts[1].keyStat}`,
    },
    {
      id: 'claim-op',
      text: pickedFacts[2].opinion,
      expectedVerdict: 'opinion',
      sourceTable: null,
      proofRowId: null,
      proofLabel: 'Personal Opinion — cannot be proved in a data table.',
    },
    {
      id: 'claim-tel',
      text: telClaimText,
      expectedVerdict: telIsHallu ? 'hallucination' : 'verified',
      sourceTable: 'B',
      proofRowId: telRow.id,
      proofLabel: `Table B [${telRow.id}] ${telRow.label}: ${telRow.value}`,
    },
  ];

  const claims = rng.shuffle(rawClaims);
  const signature = `hard:audit:${pickedFacts[0].id}:${pickedFacts[1].id}:${pickedFacts[2].id}:${telRow.id}:${telIsHallu ? 'H' : 'V'}`;

  return {
    signature,
    tier: 'hard',
    mode: 'multi-source-audit',
    hardwareLabel: tel.hwModel,
    scienceTable,
    telemetryTable,
    claims,
    missionPrompt: 'Multi-Source Audit! Stamp each claim as Verified Fact, Opinion, or Subtle Numeric/Unit Hallucination (+ attach proof from Table A or Live Telemetry Table B), then export to Desk/School!',
  };
}

// ============================================================================
// CONSTRUCTIVE VERIFIER (< 1ms)
// ============================================================================

export function verifyRound(round) {
  if (!round || typeof round !== 'object' || !round.signature) return false;
  if (KNOWLEDGE_GRAPH.length < 120) return false;

  if (round.mode === 'training-crate') {
    const start = evaluateTrainingCrate(round, []);
    if (start.passed || start.accuracy >= 100) return false;
    const solved = evaluateTrainingCrate(round, round.missingIds);
    if (!solved.passed || solved.accuracy !== 100) return false;
    // Also verify adding a distractor pollutes and fails
    const polluted = evaluateTrainingCrate(round, [...round.missingIds, round.distractorIds[0]]);
    return polluted.passed === false && polluted.polluted === true;
  }

  if (round.mode === 'privacy-shield') {
    if (!Array.isArray(round.slips) || round.slips.length < 2) return false;
    const hasPriv = round.slips.some((s) => s.expectedVerdict === 'private');
    const hasSafe = round.slips.some((s) => s.expectedVerdict === 'safe');
    return hasPriv && hasSafe;
  }

  if (round.mode === 'hallucination-scan') {
    if (!Array.isArray(round.sentences) || round.sentences.length !== 3) return false;
    const cardIds = new Set((round.fieldGuideCards || []).map((c) => c.id));
    const seenFacts = new Set();
    let hasHallu = false;
    let hasVerified = false;
    for (const s of round.sentences) {
      if (seenFacts.has(s.factId)) return false;
      seenFacts.add(s.factId);
      if (!cardIds.has(s.proofCardId)) return false;
      if (s.expectedVerdict === 'hallucination') hasHallu = true;
      if (s.expectedVerdict === 'verified') hasVerified = true;
    }
    return hasHallu && hasVerified;
  }

  if (round.mode === 'multi-source-audit') {
    if (!Array.isArray(round.claims) || round.claims.length !== 4) return false;
    const tableAIds = new Set((round.scienceTable || []).map((r) => r.id));
    const tableBIds = new Set((round.telemetryTable || []).map((r) => r.id));
    let hasV = false;
    let hasO = false;
    let hasH = false;
    for (const c of round.claims) {
      if (c.expectedVerdict === 'verified') hasV = true;
      if (c.expectedVerdict === 'opinion') hasO = true;
      if (c.expectedVerdict === 'hallucination') hasH = true;
      if (c.proofRowId) {
        if (!tableAIds.has(c.proofRowId) && !tableBIds.has(c.proofRowId)) return false;
      }
    }
    return hasV && hasO && hasH && tableBIds.size >= 4;
  }

  return false;
}
