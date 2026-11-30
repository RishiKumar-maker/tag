// Add your own cars here: one entry per .glb file, no other code to touch.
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
  // An example is included. Remove the two slashes at the start of each line below to see it
  // in the Garage (tools/make_example_car.py shows how the model was made):
  //
  // { id: 'van', name: 'Delivery Van', blurb: 'Plenty of room for the groceries.', file: 'assets/models/cars/example_van.glb', length: 3.6 },
]
