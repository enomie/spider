# Vocabulary

Purpose: the one name of each concept. Read before naming anything; add a term here first. Status: **binding**.

One name per concept. Add a term here before using it in code.

| Term | Meaning | German (UI) | Do not use |
|---|---|---|---|
| creature | any animal built by the kit | Tier | spider as a generic term, robot, entity |
| definition | the data describing a creature | Bauplan | config, blueprint |
| preset | a ready-made definition | Vorlage | template, profile |
| node | a point of the skeleton | Node | joint point, vertex |
| body node | a node of the body chain | Rumpfglied | torso part, body segment |
| leg | chain of segments from mount to foot | Bein | limb |
| segment | part of a leg between two joints | Segment | bone, link |
| thickness | radius of a chain at a joint; a segment tapers from it to the next one | Dicke | radius, width |
| segment chain | neck or tail of a skeleton animal: severable segments in a row (`createSegmentChain`) | Gliederkette | vertebra list |
| tip thickness | radius at the outer end of the last segment | Spitzendicke | end radius |
| joint | rotation point with a range | Gelenk | hinge |
| joint range | allowed angles of a joint | Drehbereich | limit, constraint |
| mount | where a leg is attached to a body node | Ansatz | hip |
| foot | end point of a leg | Fuß | tip, effector |
| foothold | surface point where a foot lands | Trittpunkt | target, contact |
| rest point | preferred foot position relative to the body | Ruhepunkt | home, default position |
| stance | foot is planted | Standphase | grounded |
| swing | foot is moving | Schwungphase | lift, step |
| gait | order and rhythm of swinging | Gangart | pattern, animation |
| grip | ability to hold a surface | Haftung | adhesion, stickiness |
| attached | mode: holding a surface | haftend | grounded |
| airborne | mode: flying or falling | in der Luft | jumping, falling |
| obstacle course | the test world | Hindernisparcours | playground, level |
| lane | one straight test track of the obstacle course | Bahn | track, row |
| terrain | the ground adopted from `suspension` | Gelände | map, landscape |
| origin shift | moving the world back toward its origin, far from the start | Nullpunktverschiebung | rebase, teleport |
| rest angle | preferred angle of a joint | Ruhewinkel | default angle |
| heading | horizontal direction of a creature or a leg | Richtung | azimuth, yaw as a noun |
| reach | horizontal distance from mount to rest point | Reichweite | radius |
| stance height | height of the lead body node above the footholds | Standhöhe | ride height |
| pose | node positions of a creature at one time | Haltung | state, snapshot |
| device loss | the browser taking the GPU away from a page; nothing is drawn afterwards | Ausfall der Grafikkarte | crash, context loss |
| test floor | flat ground for development | Testboden | ground plane |
| move input | wanted direction and strength of movement on the ground | Bewegungseingabe | control, command |
| phase | position of a leg in the gait cycle | Phase | timing, offset |
| swing end | where a swinging foot is heading; follows the foothold without leaping after it | Schwungziel | aim, target |
| swing fraction | share of the cycle a foot is in the air | Schwunganteil | duty factor |
| stride | distance the body covers during one stance | Schrittweite | step length |
| step height | how high a swinging foot lifts | Schritthöhe | lift |
| tick | one fixed simulation step | Takt | frame |
| up | direction away from the surface the creature holds | Oben | normal as a creature property |
| probe | ray casts that look for a foothold | Abtastung | scan, sensor |
| perception | everything a creature senses about the surfaces around it | Wahrnehmung | sensing, awareness |
| contact | whether a foot touches a surface | Bodenkontakt | collision |
| look ahead | checking the ground along the movement before reaching it | Vorausschau | prediction |
| obstruction | what the look ahead finds: step, wall, drop or gap | Hindernis | hazard |
| impact | where and when a creature in the air will hit a surface | Aufprall | collision, crash |
| sprint | faster running and stronger jumps while held | Sprint | boost, turbo |
| run-up | speed a creature already has that adds to its jump | Anlauf | momentum |
| push off | the legs stretching at take-off | Absprung | launch |
| push limb | a limb that is planted while a body pushes off, and so gives the jump its speed and spin; which ones depends on the gait | Sprungbein | take-off leg (take-off is that of flying) |
| spin | the angular momentum of a body in the air: set by the push limbs, unchanged until it touches something | Drehimpuls | rotation speed, tumble |
| righting | turning in the air, toward landing on the feet, only by moving limbs, tail and spine | Ausrichten im Fall | blend, air control |
| landing limit | the hardest impact the legs of a body can take up; above it the landing fails | Landegrenze | limp speed in docs, damage |
| tumble | a failed landing: going limp at a touch down harder than the landing limit | Stürzen | crash, fall (that is being in the air or of plants) |
| prepare | the last part of a jump: the legs reach for their footholds | Vorbereiten | brace |
| touch down | the moment the creature holds the surface again | Aufsetzen | impact as an event |
| ragdoll | a creature lying or falling without control, moved by physics alone, its joints kept in their ranges | Ragdoll | physics body, puppet |
| limp | going into the ragdoll, from the motion it was in | erschlaffen | collapse, die |
| carried segment | segment of a ragdoll too small for a body of its own, riding rigidly on its parent | – | merged bone, welded |
| get up | a ragdoll getting back into its movement by the muscles of its limbs | aufstehen | recover, `rise` |
| draw in | the limbs brought close to the trunk before a push | heranziehen | gather pose, key pose |
| push off (getting up) | one push of the limbs of the upper side against the ground, to tip the body over | abstoßen | stroke, turn over pose |
| hand over | the movement taking over from a ragdoll that can stand (`takeOver`): from the pose it is in, at the speed of its joints, the feet by steps (`core/takeover.ts`) | Übergabe | respawn, teleport |
| posture | how a limp body lies: on its belly, on a side or on its back | Lage | pose (the angles of the segments), position |
| front limb | a walking limb of the front half of the leg pairs, rounded up: the arms; `isFront` | Vorderbein, Arm | head legs, appendage |
| hind limb | every other walking limb | Hinterbein, Bein | rear leg |
| body volume | the shapes of everything a body is made of, alive as limp, built from `LimbBody` plus appendages and wings; keeps it out of everything (`body-volume.ts`) | Körpervolumen | hitbox, clearance (that is the body node) |
| resolver | the one last step of a tick that turns a proposed pose into one the world allows (`resolver.ts`) | Auflöser | collision fix, clamp |
| body description | the one type saying what a body is, for every creature and skeleton: segments, trunk, limbs (`LimbBody`) | Körperbeschreibung | rig, turning body |
| limb | a walking leg or arm as a chain of segments from the trunk outwards, with its mount, length, side, front or hind (`Limb`); pincers and tails are none | Gliedmaße | appendage, extremity |
| trunk | the segments of the back and body that limbs hang from; the first says how the body lies | Rumpf | torso, spine as this term |
| IK core | the one place joint angles are solved for a target (`core/ik.ts`) | IK-Kern | solver per animal |
| soft stretch | a limb easing into being straight instead of reaching full length, so its elbow or knee does not snap (`SOFT` in `core/ik.ts`) | weiche Streckung | soft IK, clamp |
| pole | the direction the elbow or knee of a living limb bends to | Beugerichtung | hint, elbow vector |
| turn to step | the one moment in each gait cycle at which a leg may lift; it waits while it is held by a neighbor (`takeStep`) | Schrittfolge | beat, slot |
| overlapping gait | a gait whose neighboring legs swing together by design, as a centipede's wave or a gallop (`isOverlapping`) | überlappender Gang | – |
| living range | how far the joint of a living limb turns where that is beyond its ragdoll range (`living` of a joint) | Bewegungsbereich im Leben | soft limit, animation range |
| center of mass | where the weight of the whole body acts | Schwerpunkt | center of the trunk, position |
| sling | what a long weapon hangs from when it is not in the hands | Tragegurt | strap |
| slot | a place on the body that keeps one weapon | Slot | holster (the thigh slot as drawn) |
| backpack | a thing worn in the middle of the back; the jetpack is one | Rucksack | pack mesh on the torso |
| back mount | the arm on the back that brings a back weapon to the shoulder and takes it back | Rückenhalterung | rail |
| belt | where the spare magazines sit round the hips | Gürtel | pouch (the spot the hand goes to) |
| draw / stow | the hand brings a weapon out of its slot / puts it back | ziehen / wegstecken | equip |
| pick up | taking a thing lying on the ground | aufheben | loot |
| loose thing | a thing in no hands, moved by physics | loses Ding | dropped item |
| role | what a limb is to do in the posture it is in, read anew every tick | Rolle | state, phase, beat |
| collider refresh | making new or moved colliders visible to ray casts without moving any body | – | world step, tick |
| absorb | the body carrying its speed on into the legs after touching down, and coming back like a damped spring | Abfedern | cushion |
| lowering | bending body nodes coming down one after another after a touch down | Absenken | settle, drop |
| debug view | drawing of rays, hits and footholds; for the tiger also colliders, body box and legs | Debug-Ansicht | overlay, gizmos |
| clearance | closest the body node may get to a surface | Abstand | margin, radius |
| ground filter | which colliders a creature takes for ground | Bodenfilter | collision group |
| body clearance | keeping drawn body parts and appendages out of surfaces by tilting and lifting them | Bodenfreiheit | collision, unsink |
| tilt | a body node turning about the joint ahead of it | Neigen | rotate as a term |
| lift | the whole body rising so no part sinks | Anheben | offset |
| aim | the surface point the pointer is on | Ziel | crosshair, destination |
| appendage | chain of segments on a body node that does not touch the ground | Anhang | extra limb |
| eye | glossy ball on the front of the lead body node | Auge | ocellus in code |
| eye stalk | appendage that carries an eye at its end | Stielauge | antenna for this |
| gaze | where a creature looks: the standing creature or its eye stalks turn toward a point | Blick | look target, head tracking |
| chelicera | short appendage with a fang in front of the mouth | Kieferklaue | jaw, mandible for this |
| fang | pointed end of a chelicera | Giftklaue | tooth |
| travel angle | angle between heading and the way a creature walks; none means forward | Laufwinkel | strafe, crab angle |
| mandible | curved biting jaw at the front of an ant head | Mandibel | pincer or forcipule for this |
| palp | feeling appendage between chelicerae and first legs; a pincer is a palp too; the small mouthparts of a crab are palps | Taster | feeler |
| antenna | long thin appendage for feeling, ahead of a centipede or an ant | Fühler | feeler |
| forcipule | curved poison claw beside a centipede's head | Giftzange | maxilliped, pincer for this |
| pincer | appendage ending in two fingers | Zange | claw, pedipalp in code |
| tail | appendage reaching back from the rear of the body | Schwanz | metasoma in code |
| stinger | pointed end of a tail | Stachel | sting, needle |
| sway | small swinging of the joints of an appendage | Mitschwingen | wobble |
| jump path | the planned path of a jump | Sprungbahn | flight (that is flying), trajectory, arc |
| charge | holding the jump key to build power, shown as a crouch; possible while walking | Aufladen | wind-up, tension |
| power | share 0..1 of the full jump strength | Kraft | force, strength |
| bend | largest angle between a body node and the one before it; none means rigid | Biegung | flex, twist |
| trail | path the lead body node has taken, followed by bending nodes | Spur | history, path |
| head legs | the first leg pairs, which steer the orientation | Kopfbeine | front legs as a group |
| let go | leave the surface and fall | loslassen | drop, release |
| control frame | rotation that carries the move input onto walls and ceilings | Steuerrahmen | camera frame |
| body part | a body node, leg pair or appendage as a target for a skin | Körperteil | mesh, piece |
| skin | how a body part looks; names one of the skins below | Haut | surface (that is what a creature walks on), material in a definition |
| chitin | plain matte skin, used when none is named | Chitin | default, plain |
| gloss | shiny skin whose color shifts with the view angle | Käferglanz | shine, iridescent as a term |
| velvet | soft skin with a sheen at grazing angles | Samt | sheen, fuzz |
| satin | opaque skin with a broad soft shine and a fine grain, as of a crab shell | Seidenmatt | semi gloss |
| lacquer | hard opaque skin with a sharp shine and fine grain | Lackpanzer | gloss (that shifts color) |
| body shape | look of a body node other than an ellipsoid: head, thorax, scale, gaster, plate, shield, turret | Körperform | mesh |
| scale | upright flat node of an ant's waist | Schuppe | petiole in code |
| gaster | the big rear node of an ant | Hinterleib der Ameise | abdomen in code for ants |
| drop tip | closed, pointed drop with a round bulb at its attach point; the one shape for claws, fangs, stingers, blades, pincer fingers and the pod fruits of plants | Tropfenspitze | cone, hook mesh, spike |
| instance pool | draws repeated parts of one shape and look as one instanced mesh, for any number of creatures | – | drop pool, part pool |
| claws | two small hooks drawn at a foot | Krallen | tarsus |
| fur | skin of many short hairs | Fell | hair, pelt |
| coat | fur and stripes of a skeleton animal, over the colors of its body net | Fellkleid | pelt |
| translucent | skin that shows the innards beneath it and lets light through thin places | durchscheinend | subsurface, glass |
| innards | the dark lobes and gut seen inside a translucent part | Innenleben | organs, subsurface layer |
| pigment | share of the creature's own color in translucent skin | Eigenfarbe | saturation |
| luster | how much translucent skin reflects | Glanzgrad | shine, gloss (that is a skin) |
| environment map | image of the surroundings that glossy skins reflect | Umgebungsbild | reflection texture, skybox |
| shell | one of the stacked layers that draw fur | Schale | slice, pass |
| distance level | how many shells are drawn, chosen by the distance to the camera | Distanzstufe | LOD as a term in code |
| mottling | uneven coloring of fur and velvet: blotches, grizzled hairs, leg rings | Melierung | noise, texture |
| chevrons | marking of angles along the back of an abdomen | Winkelflecken | arrows |
| cap | marking of a dark crown on a head | Kappe | helmet |
| tergites | marking of the rear edges of the overlapping rings of a gaster, with pale specks | Segmentringe | rings |
| marking | light drawing on a body part; names one of the markings below | Zeichnung | pattern (a gait word), texture |
| bands | marking of rings across a part | Bänder | rings |
| stripe | marking of one line along the back of a body node | Rückenstreifen | line |
| backlight | light shining through a thin part seen against the sun | Durchleuchten | translucency (translucent is a skin), subsurface |
| colors | the colors of a creature: body, legs, joints and markings | Farben | palette, theme |
| stripes | marking of three lines along the back of a body node | Längsstreifen | lines |
| mottling | irregular lighter and darker spots on the ground | Flecken | noise as a term, texture |
| lawn | short grass drawn in shells on the terrain around the creature | Rasen | grass field, turf |
| size factor | how much a whole creature is resized against the dimensions written in its preset | Größenfaktor | zoom |
| metal spider | the mechanical four-legged preset | Metallspinne | robot, tank, walker |
| dome | round-topped, flat-bellied front node of the metal spider | Kuppel | head for this |
| pod | tall rounded rear node of the metal spider | Kapsel | abdomen for this |
| enamel | skin of painted sheet metal under clear coat | Autolack | lacquer (that is armor), paint |
| metal | skin of brushed bare metal | Metall | steel, chrome |
| seams | marking of the grooves and rivets of sheet metal | Fugen | panel lines |
| foot pad | dark cushion drawn at a foot of the metal spider | Fußpolster | shoe, sole |
| coupling | plain piece drawn between two body nodes to close the gap | Verbindungsstück | waist (that is a scale), bellows |
| plate | flat overlapping body node, its rear edge raised over the next one | Platte | tergite in code, scale (that is an ant waist) |
| shield | flat front body node, broad at the back and cut off squarely toward the mouth | Rückenschild | carapace for this |
| carapace | body shape of a crab: broad toothed front edge, narrower rear | Krabbenpanzer | shield (flat front node of the scorpion) |
| flatness | share by which the cross-section of a segment is narrower from side to side than from top to bottom | Abflachung | squash |
| fingers | the two points of a pincer; upright fingers open up and down | Scherenfinger | dactyl |
| threat | a standing creature raising its pincers at something close | Drohhaltung | attack, aggression |
| turret | body shape of the harvestman: folds across the back and a mound that carries the eyes | Augenhügel | ocularium in code |
| granules | marking of a grainy surface, felt by the light only | Körnung | noise, grain as a term |
| orb eye | glowing ball one can look into, drawn like a fruit of the trees, opaque | Kugelauge | fruit eye |
| lens | eye made of dark coated glass | Linse | camera, sensor |
| plant | anything grown by the plant system in `src/plants/` | Pflanze | tree as a generic term, flora |
| plant node | a ball of a plant, where segments meet and buds sit | Knoten | joint (that rotates) |
| plant segment | tapered piece of stem between two plant nodes | Segment | internode in code, bone |
| axis | one shoot: a chain of plant segments; the stem has order zero, its branches one | Trieb | limb |
| branch | an axis growing from a bud | Abzweigung | |
| bud | place at a plant node where a branch may grow | Knospe | sprout |
| leaf arrangement | how buds follow each other around a stem: alternate, opposite, spiral | Blattstellung | phyllotaxis in code |
| gnarl | how sharply a stem kinks and how thick its nodes are | Knorrigkeit | twist, noise |
| growth direction | where branches pull: upward, outward or downward | Wuchsrichtung | tropism in code |
| seed | number that picks one individual plant | Zufallszahl | |
| leaf | flat green part at a plant node: stalk and blade | Blatt | foliage |
| leaf shape | outline of a blade: lanceolate, ovate, heart, grass | Blattform | leaf type |
| leaf stalk | thin piece between node and blade | Blattstiel | petiole in code |
| midrib | light middle line of a blade | Mittelrippe | vein |
| leaf density | share of the leaf places that carry a leaf | Blattdichte | |
| droop | how far a leaf bends down toward its end | Durchhängen | sag |
| blossom | flower at a twig of a plant | Blüte | flower in code |
| fruit | berries, fruit or cone at a twig of a plant | Frucht | |
| organ | a blossom or a fruit, as data | Blütenstand oder Frucht | |
| blossom shape | look of a blossom: star, daisy, umbel, catkin | Blütenform | flower type |
| juice | small balls a burst fruit scatters; a drop that landed lies as a splat | Saft, Klecks | debris, goo |
| fruit shape | look of a fruit, such as berries, round, cone or pods | Fruchtform | fruit type |
| plant field | many plants drawn together in shared instances | Pflanzenfeld | forest, patch (the lawn patch) |
| lignification | stem turning to wood, thick old parts first | Verholzung | |
| bark | rough brown surface of a woody part, drawn by a shader | Rinde | |
| crown start | share of the stem without branches | Kronenansatz | |
| crown shape | how long the limbs are by height: free, cone, round, umbrella | Kronenform | silhouette |
| irregularity | how far the limbs of a plant stray from its even pattern: direction, length, angle, gaps | Unregelmäßigkeit | chaos, noise |
| leaf cluster | leaves at one leaf place of a twig | Laubbüschel | tuft |
| twig | a thin outer part that carries leaves | Zweig | |
| wood capsule | solid piece of a plant that creatures can hold on to | Holzkapsel | hitbox |
| forest tile | square of the forest, built and dropped as one plant field | Waldkachel | chunk |
| impostor | flat pictures of a plant that stand in for it far away | Fernbild | billboard |
| soil | bare ground around a plant, where lawn and tufts stop | Erde | dirt |
| tuft | a bunch of blades standing on the ground, one of a few kinds | Grasbüschel | clump |
| meadow | the tufts around the creature | Wiese | |
| rosette | a plant whose long leaves spring from the ground | Rosette | |
| frond | a long leaf with leaflets on both sides of its midrib | Wedel | |
| bark kind | colors and pattern of the woody parts | Rindenart | |
| toolbar | the controls at the top right of the screen | Werkzeugleiste | hud as a term |
| pause menu | overlay that stops the game and lists the controls; holds the page navigation, and on the other pages is just the menu | Pausemenü | settings, dialog |
| page navigation | the links in the menu to every page of the build, the same on all pages | Seitennavigation | tabs, routing |
| sky | everything behind the world: color, sun and clouds | Himmel | skybox, background |
| sun disc | the visible round sun in the sky | Sonnenscheibe | sun ball |
| sun rays | short flickering rays drawn around the sun disc | Flimmerstrahlen | corona, lens flare |
| god rays | streaks of light from the sun through gaps between things that cover the sky | God Rays | light shafts, volumetric light |
| cloud | drifting white and gray shape in the sky | Wolke | fog (that is the haze) |
| blade | flat curved point at the end of an appendage | Klinge | sword, scythe |
| crest | body shape of a head shield that sweeps back into a raised point | Kamm | horn, frill |
| warrior | the SciFi preset with four walking legs and two raised blade arms | SciFi-Krieger | arachnid, bug |
| glass eye | eye cut into facets: a colored gem under a clear glass shell | Glasauge | eye glow, lens (dark coated glass) |
| tanker | the huge SciFi preset with six legs and a domed armor | SciFi-Tanker | boss, tank |
| rise | how far a rigid body node is carried above the line of the body | Anhebung | lift (the clearance word) |
| slope | angle a rigid body node is pitched up at its front | Aufrichtung | tilt (the clearance word) |
| mantis | the SciFi preset with a raised thorax and folded catching arms | SciFi-Mantis | praying mantis in code |
| arthropod | creature of the kit in the dropdown, as opposed to the vertebrates | Gliederfüßer | spider for all of them |
| vertebrate | skeleton animal in the dropdown | Wirbeltier | – |
| actor | what the demo has on the stage, creature or skeleton animal, driven the same way | – | entity, player |
| side panel | the folding editor at the left | Seitenleiste | sidebar in code |
| meter | times named parts and keeps the latest samples of each | – | profiler, monitor |
| budget | the most a measured part may reach | – | limit as a term for the value set |
| benchmark | a repeatable run that records the meter for a while and returns a report | – | |
| volume part | one shape of the body volume | Volumenteil | collider (that is Rapier's) |
| penetration depth | how far a volume part reaches into the world, meters (`penetration.ts`) | Eindringtiefe | overlap, clipping |
| solid | a creature whose pose goes through the resolver | fest | |
| hand target | where one hand is to be in a tick: place, orientation, side of the elbow, shape of the digits | Handziel | hand goal, hand pose |
| arm source | what gives an arm its hand target in a tick: ground, free or grip | Armquelle | arm mode, arm state |
| hand frame | where a wrist is to be and how the hand is turned there, with the side of the elbow | Handrahmen | hand pose, hand transform |
| elbow swivel | the elbow going round the line from shoulder to wrist, wrist and hand staying | Ellbogendrehung | elbow roll, pole twist |
| holdable | the data of something held: grips, sight line, muzzle | Haltbares | weapon (in the kit), item |
| grip frame | where a hand lies on a holdable, how turned, its elbow and digits | Griffrahmen | handle, socket |
| sight line | the line along a holdable that the aiming eye looks down | Visierlinie | aim line |
| aim target | the point what is held is aimed at | Zielpunkt | aim (that is the pointer point) |
| carry style | how something held is carried: ready or aimed | Trageweise | stance, weapon mode |
| body anchor | the spot on the body a long weapon rests on: shoulder pocket or top of the shoulder | Anlagepunkt | mount, socket |
| give | how far the shoulder lets what rests on it shift, so the sight line runs through the eye | Nachgeben | correction, snap |
| weapon spring | what is held as a mass in compliant arms: it lags behind pushes and turns, and jumps from recoil | Waffenfeder | smoothing, shake |
| recoil | the push of a round on what is held | Rückstoß | kickback animation |
| reload | the support hand changing the magazine, leg by leg as it arrives | Nachladen | reload animation |
| pouch | where on the body the spare magazines are | Magazintasche | inventory |
| crate | what is picked up with both hands, carried and put down | Kiste | box (the drawn shape) |
| load | the mass in the arms, which moves the center of mass and slows the walk | Last | weight (of a segment: mass) |
| center of mass | the middle of all that weighs, body and load; it stays over the feet | Schwerpunkt | balance point |

Verbs: `create`, `update`, `dispose`, `solve`, `validate`, `jump`, `charge`, `release`, `letGo`, `look`, `shift`, `grow`.
| sever | cutting a leg off from a segment outward | Abtrennen | amputate, destroy |
| stump | what stays on the creature of a severed leg | Stumpf | rest |
| severed piece | the part that came off a leg | abgetrenntes Stück | debris as a kit term, gib |
| shot | a ray fired at a creature; a hit names leg and segment | Schuss | bullet |
| shooting mode | demo mode in which a click fires a shot | Schiessmodus | combat mode |
| heal | giving a creature all its segments back | Heilen | reset, repair |
| neighbor | the next leg with all segments ahead or behind on the same side, or across in the same pair | Nachbarbein | adjacent |
| limp | the slower, lurching walk after losing legs | Hinken | hobble |
| sag | the body leaning and sinking toward the legs it has lost | Schräglage | slump, droop |
| downed | a creature with too few legs to carry it: it lies and cannot walk or jump | liegend | dead, disabled |
| hold on | keeping grip on a steep surface or a ceiling; it takes more whole legs than standing | Halten | cling |
| wing | chain with a membrane on a body node, used to fly | Flügel | ala, fin |
| wing case | hard cover over a folded hind wing | Deckflügel | elytron in code, shell (that is fur) |
| leading edge | front edge of a wing: a chain of joints from its mount to its tip | Vorderkante | costa |
| vein | stiff line in a membrane | Ader | midrib (of a leaf) |
| wing pose | angles of a wing: folded, spread, or at one end of a wingbeat | Flügelhaltung | state |
| sweep | how far a wing points backward | Pfeilung | heading |
| raise | how far a wing points above level | Hebung | lift (the clearance word) |
| twist | turn of a wing about its leading edge | Anstellung | tilt (the clearance word) |
| membrane | thin see-through area of a wing | Flügelhaut | skin (that is a look) |
| wingbeat | one down and up stroke of a wing | Flügelschlag | flap, stroke as a kit term |
| blur fan | the see-through fan drawn instead of single wingbeats | Unschärfefächer | motion blur, ghost |
| flying | mode: moving through the air on wings | fliegend | flight as a noun for the mode |
| take-off | the change from holding a surface to flying | Abheben | launch, push off (that belongs to the jump) |
| hover | flying on the spot | Schweben | float |
| approach | the path from flying onto a spot, braking, then the landing | Anflug | jump path (that is of a jump) |
| glide | flying on still wings | Gleiten | soar, coast |
| facing | level direction a flying body is to look, if it may differ from the way it flies | Blickrichtung | look (turns a standing creature) |
| pumping | the rear moving in and out while preparing to fly | Pumpen | breathing |
| flanks | marking of pale triangles along the sides of a body node | Seitenzacken | zigzags |
| climb | the upward part of the wanted direction while flying | Steigen | slope, lift |
| flight pose | legs of a flying creature, gathered below the body | Flughaltung | jump pose (that is of a jump) |
| lean | a flying body pitching with its climb and rolling into turns | Schräglage im Flug | tilt (the clearance word) |
| flight preparation | what a winged creature does while charging past full power, before it can take off | Flugvorbereitung | prepare (that is the end of a jump), warm-up |
| break | parting a plant at a plant segment | Abbrechen | sever (legs only), destroy |
| broken piece | what came off a plant: a plant of its own | Bruchstück | severed piece (of a leg), debris |
| plant stump | what stays of a plant after a break | Pflanzenstumpf | rest |
| durability | how many hits a plant segment takes before it breaks | Haltbarkeit | health, hit points |
| fall | how a broken piece topples about the break and settles on the ground | Sturz | topple animation |
| blast | hits on everything of a plant that an explosion reaches | Sprengung | explosion damage |
| splinter | chip or jagged end of light wood where a shot or a break opened it | Splitter | shard, debris |
| test course | the plain scene of `locomotion-test.html` for tuning movement | Teststrecke | level, parkour in code |
| station | one obstacle or stretch of the test course with its start point | Station | stage (of a plan), checkpoint |
| meter grid | lines one meter apart in world coordinates | Meterraster | texture, checkerboard |
| autopilot | steering that runs a station in a loop without input | Automatik | AI, behavior |


## Skeleton animals

Terms of the `skeleton/` folders; a skeleton animal is a creature.

| Term | Meaning | German (UI) | Do not use |
|---|---|---|---|
| skeleton | the segments and joints of a creature as one tree, for animation and ragdoll | Skelett | rig, armature |
| trunk | pelvis, lower back and chest | Rumpf | torso |
| spine | the joints from skull to tail tip that shape the back curve | Wirbelsäule | backbone |
| back curve | shape of the spine seen from the side | Rückenlinie | arch |
| spine bend | shoulders and hips each pitching with their own surface, the back curving between them | Rückenbeugung | flex (the gallop's), hinge |
| embrace | forelegs reaching further up and out on a steep surface | Umgreifen | hug as a term |
| claw | curved tip on the toes, out while gripping | Kralle | nail |
| paw | the foot of a cat: toes and pads | Pfote | hand |
| digit | a toe, finger or thumb: a base bone and a tip bone | Finger oder Zehe | phalanx |
| thumb | the inner digit of a paw that closes against the others | Daumen | dewclaw |
| hand net | the part of a body net that is one hand: palm, fingers and thumb as one surface | Handnetz | hand mesh, glove |
| paw net | the part of a body net that is one paw: pads and toes as one surface | Tatzennetz | paw mesh |
| palm | the flat of the hand between wrist and knuckles | Handfläche | metacarpus (that is the bone) |
| grip curl | digits closing around what is climbed, each until it touches the surface | Greifen | clench |
| test bench | a scripted scene that measures where paws and trunk really are | Prüfstand | sandbox |
| turn spread | paws set wider apart while turning | Kurvenspreizen | lean |
| shoulder blade | segment that slides on the chest and carries a front leg | Schulterblatt | scapula in code |
| ball joint | joint that turns about three axes | Kugelgelenk | spherical joint outside Rapier calls |
| ragdoll | the skeleton driven by physics alone | Ragdoll | puppet |
| motion layer | one of the stacked sources of movement | Bewegungsebene | track, channel |
| locomotion | motion layer that places the paws | Fortbewegung | movement system |
| posture | motion layer that shapes back, height, head and tail | Körperhaltung | pose (node positions), style |
| walk | gait with at least two paws down | Schritt | |
| trot | gait moving diagonal pairs | Trab | |
| footfalls | when each paw lifts in trot and gallop, as shares of the cycle | Fußfolge | phases (all gaits' timing) |
| gallop | fastest gait | Galopp | run |
| aerial phase | part of a gait with no paw down | Flugphase | flight, suspension |
| lower jaw | segment on the skull that opens the mouth; its joint turns about one axis | Unterkiefer | mandible (that is the ant), jaw alone |
| ear | segment standing up from the skull on each side; posed and animated, not part of the ragdoll | Ohr | |
| eye | short segment on each side of the skull, drawn as eyeball and pupil; posed and animated, not part of the ragdoll | Auge | |
| skull | segment of the head that carries the lower jaw | Schädel | |
| hinge | kind of joint that turns about one axis | Scharniergelenk | hinge as a word for any joint |
| slide | a joint shifting along its segment, as at the shoulder blade | Verschieben | translation |
| proportions | size, leg length and trunk length of a skeleton as factors | Proportionen | scale |
| animal motion | how one skeleton animal moves: its gaits, back, climbing, jump and spine | Bewegungsart | mover, profile |
| quadruped | a skeleton animal that walks on four legs; its shared settings are tuned after the tiger | Vierbeiner | tiger as a word for any of them |
| damping share | share of the way to a goal covered in one step by something closing on it | – | blend factor |
| walker | the movement of one skeleton animal, driven the same way for every animal | – | mover, controller |
| animal kind | everything that sets one skeleton animal apart on the stage: movement, look, body, getting up | – | type, class |
| body frame | the two girdles of an animal, on the ground or in the air, and the middle, up and forward they give | – | transform |
| gait state | what walking and flying both write: speed, cycle, blend of the gaits | – | walk data |
| idle | what one does that only stands: breathes, shifts its weight, looks around, moves its tail | Ruhe | waiting |
| idle wave | the circle function of the time that all idle motion is built on | Ruhewelle | breath curve |
| glance | where the head has to turn to see a point | – | look target |
| gecko | the small climbing lizard among the skeleton animals, after a tokay gecko | Gecko | lizard |
| splay | how far a segment is swung out to its side from the body's middle plane | Abspreizen | spread, abduction |
| chimpanzee | the ape among the skeleton animals | Schimpanse | ape, monkey |
| humanoid | the upright two-legged figure among the skeleton animals | Humanoide | human, character, NPC |
| upright walking | the humanoid's walk on two feet | aufrechter Gang | biped gait |
| gait channel | one movement of trunk or arms as a wave of the stride phase (`GaitChannel`) | Gangkanal | curve, oscillator |
| gait style | all gait channels and step settings of one way of walking (`GaitStyle`) | Gangbild | mood, preset, animation |
| gait difference | what a style adds to the neutral walk, by a weight (`GaitDifference`) | Gangabweichung | overlay, blend |
| weight shift | the pelvis going sideways over the standing foot | Gewichtsverlagerung | sway (that is of appendages) |
| view mode | how one plays or looks on: view (orbit), third person, first person (`app/game-camera.ts`) | Ansicht | camera mode |
| slide | a backboned animal going aside, back or slantwise while it keeps facing the view (`slide`, `core/skeleton/body-path.ts`) | seitwärts gehen (strafen) | strafe |
| facing the view | a mode in which one faces where the camera looks and goes any way from there (`isFacingView`) | Blickmodus | strafe mode, aim mode |
| rearing up | going from all fours up onto the hind legs and back (`stand-up.ts`), every backboned animal | Aufrichten | getting up (that is from lying), upright gait (that is walking so) |
| ducking | getting low on bent legs to get under things (`toggleDuck`), every one who walks (`core/duck.ts`) | Ducken | crouch (that is of a jump's charge), sneaking |
| foot roll | a foot rocking from its heel onto its ball while it steps | Abrollen | heel-toe as a term |
| mantle | the humanoid pulling itself up over a ledge by its hands | Hochziehen | pull up as a term in code |
| vault over | mantling a thin wall and dropping down behind it | Überklettern | jump over |
| wall climbing | the humanoid going up, down and along a high face by hands and feet | Wandklettern | free climbing in code |
| hold | the spot on a face a hand or foot rests on | Griff | grip (the grasp) |
| ledge | the top edge of a face that can be mantled | Kante | lip |
| knuckle walking | an ape's walk on all fours, the hands resting on the middle of the curled fingers | Knöchelgang | fist walking |
| magnified | a small animal moved in a world blown up until its legs are as long as a big one's, and shown scaled back | vergrößert | scaled world |
| sprawled | legs held out to the sides, elbows and knees up, as a lizard's | gespreizt | |
| girdle | shoulders or hips as a point over the surface, with its own up and way ahead | Gürtel | node, joint |
| body path | the way the shoulders take over any surface and the hips follow | Körperbahn | mover, controller |
| footstep plan | the next footholds of every foot with their times, from which the body path is computed | Trittplan | prediction, route |
| trail | samples of the body path behind the shoulders, on which the hips follow | Spur | history, track |
| spine chain | the segments from the trunk out to the nose and to the tail tip, each following its parent and giving way to obstacles | Wirbelkette | body chain (that is the kit's trailing body) |
| push off | first part of a leap: forepaws up, the trunk rears, the hind legs still down | Abdrücken | crouch (that is charging) |
| stoop | bending over from the hips up a slope, the more the steeper | gebückt gehen | crouch (that is charging), duck |
| settle | last part of a leap: the hips come down behind the planted forepaws | Aufsetzen | landing (that is the whole touchdown) |
| footwork | where and when the paws step | Schrittführung | stepper |
| body net | triangle net over a skeleton, only the left half stored and the rest its mirror image; generated, later edited | Körpernetz | mesh, skin (that is a look) |
| body form | a shape added to or cut out of a generated body net where no bone gives one, such as a brow | Körperform | sculpt, bump |
| bone weight | share with which a point of a body net follows a segment of the skeleton | Knochengewicht | rigging |
| body editor | page on which the body net of a skeleton animal is shaped | Körper-Editor | character editor, designer |
| body palette | the few colors the triangles of a body net take | Körperpalette | theme, colors (those of a creature of the kit) |
| body file | a shaped body net saved as JSON, its points bound to segments by name; the demo takes it | Körperdatei | preset, asset |
| fit | carrying a body net over to a skeleton of other proportions, along its bones | Anpassen | retarget, scale |
| preview | the body editor playing a movement with the shaped body | Vorschau | animation mode |
| part | head, torso or legs of the humanoid, a body net and a body file of its own | Teil | slot, mesh |
| seam ring | ring of points two parts share; locked, so parts always fit together | Nahtring | edge loop |
| figure color | skin, hair, eyes or lips of the humanoid: a color of the figure, not of a part, chosen from its shades | Figurfarbe | skin (the look of a creature of the kit) |
| glow color | a color of the body palette that shines by itself | Leuchtfarbe | emissive color |
| status light | a glow color on a body that shows the state of its wearer, such as the fuel of the jetpack | Statuslicht | indicator, lamp |
| part variant | another body file of a part, `humanoid-<part>-<variant>.json`; without a variant name it is the base one | Teilvariante | scifi variant (a creature of the kit) |
| SwarmFront uniform | the humanoid's own soldier outfit, made of part variants | SwarmFront-Uniform | trooper, armor (that is a skin) |
| bead | the slight swelling around the lower edge of the helmet | Wulst | brim |
| chin strap | the raised band along the jaw that holds the helmet; part of the head's surface | Kinnriemen | a separate strap piece |
| view link | an address of the body editor that says what to show and from where | Direktlink | deep link |
| soldier | a humanoid fighter of Swarmfront: the player or an NPC comrade | Soldat | trooper, marine |
| enemy | a hostile creature of Swarmfront, one of the spider kinds | Gegner | monster, mob |
