// Add your own cars here: one entry per .glb file, no other code to touch.
// Every car in the game is a .glb. The default car (DEFAULT_CAR_ID in constants.js) is the Aventador,
// and the Garage always lists it first.
//
//   {
//     id: 'taxi',                                  // unique, lowercase letters/digits/-/_
//     name: 'City Taxi',                           // shown in the Garage
//     blurb: 'Boxy, loud and everywhere.',         // one line under the name
//     file: 'assets/models/cars/taxi.glb',         // path from the project root
//     length: 3.4,                                 // optional: how long the car is in the game, in
//                                                  //   world units (default 3.2). The model is scaled to fit.
//     rotateY: 0,                                  // optional: degrees to turn the model if it faces the
//                                                  //   wrong way (it should face +Z, see CAR_GUIDE.md)
//     bodyMaterials: ['Body'],                     // optional: names of the materials that take the
//                                                  //   player's paint colour (default: any whose name
//                                                  //   contains "body" or "paint")
//     wheels: 'wheel|tyre|tire',                   // optional: regular expression matching wheel node names
//   }
//
// CAR_GUIDE.md explains how to prepare a model so the wheels spin and the
// paint colour applies.
export const GLB_CARS = [
  // An example is included. Remove the two slashes at the start of the line below to see it
  // in the Garage (tools/make_example_car.py shows how the model was made):
  //
  // { id: 'van', name: 'Delivery Van', blurb: 'Plenty of room for the groceries.', file: 'assets/models/cars/example_van.glb', length: 3.6 },

  // The cars below are listed roughly from tame to wild, and sized in proportion to each
  // other (and to the Police Cruiser). bodyMaterials names the paint that takes the player's
  // colour; the rest (glass, trim, lights, tyres) keeps its own look. Credits are in README.md.
  { id: 'hatchback', name: 'Hatchback', blurb: 'Small, nippy and easy to park.', file: 'assets/models/cars/hatchback.glb', length: 2.5, bodyMaterials: ['LightBlue'] },
  { id: 'sedan', name: 'Sedan', blurb: 'Everyday wheels with a little attitude.', file: 'assets/models/cars/sedan.glb', length: 3.2, bodyMaterials: ['Blue'] },
  { id: 'taxi', name: 'City Taxi', blurb: 'Boxy, loud and everywhere.', file: 'assets/models/cars/taxi.glb', length: 3.2, bodyMaterials: ['Yellow'] },
  { id: 'suv', name: 'SUV', blurb: 'Tall, tough and happy off the road.', file: 'assets/models/cars/suv.glb', length: 3.2, bodyMaterials: ['White'] },
  { id: 'fastback', name: 'Fastback', blurb: 'Sleek lines made for sharp turns.', file: 'assets/models/cars/fastback.glb', length: 3.0, bodyMaterials: ['White'] },
  { id: 'street_racer', name: 'Street Racer', blurb: 'Low, loud and always in a hurry.', file: 'assets/models/cars/street_racer.glb', length: 3.0, bodyMaterials: ['Orange', 'DarkOrange'] },
  { id: 'rx7', name: 'RX-7', blurb: 'Retro coupe with pop-up headlights.', file: 'assets/models/cars/rx7.glb', length: 3.2 },
  { id: 'dominus', name: 'Dominus', blurb: 'Low, wide and all wing.', file: 'assets/models/cars/dominus.glb', length: 3.2 },
  { id: 'aventador', name: 'Aventador', blurb: 'Lamborghini V12. The default car, and the poster on every bedroom wall.', file: 'assets/models/cars/aventador.glb', length: 3.4 },
]
