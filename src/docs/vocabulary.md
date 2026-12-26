# Vocabulary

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
| prepare | the last part of a flight: the legs reach for their footholds | Vorbereiten | brace |
| touch down | the moment the creature holds the surface again | Aufsetzen | impact as an event |
| absorb | the body dipping after touch down | Abfedern | cushion |
| lowering | bending body nodes coming down one after another after a touch down | Absenken | settle, drop |
| debug view | drawing of rays, hits and footholds | Debug-Ansicht | overlay, gizmos |
| clearance | closest the body node may get to a surface | Abstand | margin, radius |
| body clearance | keeping drawn body parts and appendages out of surfaces by tilting and lifting them | Bodenfreiheit | collision, unsink |
| tilt | a body node turning about the joint ahead of it | Neigen | rotate as a term |
| lift | the whole body rising so no part sinks | Anheben | offset |
| aim | the surface point the pointer is on | Ziel | crosshair, destination |
| appendage | chain of segments on a body node that does not touch the ground | Anhang | extra limb |
| eye | glossy ball on the front of the lead body node | Auge | ocellus in code |
| chelicera | short appendage with a fang in front of the mouth | Kieferklaue | jaw, mandible |
| fang | pointed end of a chelicera | Giftklaue | tooth |
| palp | feeling appendage between chelicerae and first legs; a pincer is a palp too | Taster | feeler, antenna |
| pincer | appendage ending in two fingers | Zange | claw, pedipalp in code |
| tail | appendage reaching back from the rear of the body | Schwanz | metasoma in code |
| stinger | pointed end of a tail | Stachel | sting, needle |
| sway | small swinging of the joints of an appendage | Mitschwingen | wobble |
| flight | the planned path of a jump | Sprungbahn | trajectory, arc |
| charge | holding the jump key to build power, shown as a crouch; possible while walking | Aufladen | wind-up, tension |
| power | share 0..1 of the full jump strength | Kraft | force, strength |
| bend | largest angle between a body node and the one before it; none means rigid | Biegung | flex, twist |
| trail | path the lead body node has taken, followed by bending nodes | Spur | history, path |
| head legs | the first leg pairs, which steer the orientation | Kopfbeine | front legs as a group |
| let go | leave the surface and fall | loslassen | drop, release |
| control frame | rotation that carries the move input onto walls and ceilings | Steuerrahmen | camera frame |

Verbs: `create`, `update`, `dispose`, `solve`, `validate`, `jump`, `charge`, `release`, `letGo`, `shift`.
