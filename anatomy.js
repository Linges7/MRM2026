// MIX & MATCH boards.
// Each board is an unlabelled diagram. Each label is one blank the user fills by dragging a term onto it.
//   x, y  : pixel position of the label line's free end on the ORIGINAL image (size W x H)
//   side  : where the term tag sits relative to that point: 'l' left, 'r' right, 't' above, 'b' below
//   term  : the correct answer (two labels may share a term; either chip counts)
//   note  : function / supply, shown after Check
//   ex    : clinical example or pathophysiology, shown after Check
// To add a board: add an object to anatomyBank with its image in images/.
const anatomyBank = [
  {
    id: 'leg_cross_section',
    title: 'Leg cross-section',
    sub: 'Mid-calf, viewed from below as on CT or MRI. Anterior is at the top, lateral on the left.',
    image_url: 'images/mixmatch_leg_cross_section.jpg',
    W: 2240, H: 1850,
    groups: [
      { name: 'Anterior compartment', color: '#4F73B5', text: 'Dorsiflexors and toe extensors. Deep peroneal nerve, anterior tibial artery. Commonest site of acute compartment syndrome.' },
      { name: 'Lateral compartment', color: '#3F8F22', text: 'Evertors (peroneus longus and brevis). Superficial peroneal nerve.' },
      { name: 'Deep posterior compartment', color: '#C27C3E', text: 'Tibialis posterior, FDL, FHL. Tibial nerve with the posterior tibial and peroneal vessels.' },
      { name: 'Superficial posterior compartment', color: '#D23F47', text: 'Gastrocnemius, soleus and plantaris (triceps surae): the main push-off muscles.' }
    ],
    labels: [
      { x: 862, y: 264, side: 'l', term: 'Tibialis anterior', note: 'Dorsiflexes and inverts the foot. Deep peroneal nerve, mainly L4.', ex: 'Common peroneal palsy at the fibular neck → weak tibialis anterior → foot drop and steppage gait; managed with an AFO.' },
      { x: 1055, y: 209, side: 't', term: 'Deep peroneal nerve and anterior tibial vessels', note: 'Neurovascular bundle lying on the interosseous membrane in the anterior compartment.', ex: 'In anterior compartment syndrome, raised pressure stops capillary flow and the deep peroneal nerve becomes ischaemic first → numb first web space and pain on passive toe flexion, before the pulses are lost.' },
      { x: 727, y: 404, side: 'l', term: 'Extensor hallucis longus', note: 'Extends the big toe and helps dorsiflexion. Deep peroneal nerve.', ex: 'Weak big-toe extension is the classic sign of an L5 root lesion, e.g. L4/5 disc prolapse.' },
      { x: 649, y: 562, side: 'l', term: 'Interosseous membrane', note: 'Fibrous sheet between tibia and fibula that separates the anterior from the deep posterior compartment.', ex: 'Origin of tibialis anterior and tibialis posterior; transmits load between the two bones.' },
      { x: 601, y: 660, side: 'l', term: 'Extensor digitorum longus', note: 'Extends toes 2 to 5 and dorsiflexes. Deep peroneal nerve.', ex: 'In foot drop all toe extensors are weak, so the toes catch in swing; patients hitch the hip or circumduct.' },
      { x: 582, y: 807, side: 'l', term: 'Peroneus brevis', note: 'Everts the foot. Superficial peroneal nerve. Inserts on the base of the 5th metatarsal.', ex: 'An inversion sprain can avulse its insertion → fracture of the base of the 5th metatarsal.' },
      { x: 566, y: 918, side: 'l', term: 'Superficial peroneal nerve', note: 'Supplies the peronei and the skin of most of the dorsum of the foot.', ex: 'It pierces the deep fascia about 10–12 cm above the lateral malleolus, a site of entrapment (lateral leg pain, numb dorsum, eversion intact).' },
      { x: 561, y: 1032, side: 'l', term: 'Peroneus longus', note: 'Everts the foot, plantarflexes the 1st ray and supports the arches. Its tendon runs under the cuboid.', ex: 'Common peroneal nerve palsy → weak eversion and dorsiflexion, but inversion (tibial nerve) is spared.' },
      { x: 602, y: 1177, side: 'l', term: 'Fibula', note: 'Non weight-bearing bone of the lateral leg; muscle attachment and the lateral malleolus.', ex: 'The common peroneal nerve winds superficially round the fibular neck → compressed by casts, leg crossing, weight loss or a fibular neck fracture.' },
      { x: 686, y: 1344, side: 'l', term: 'Peroneal vessels', note: 'Branch of the posterior tibial artery running in the deep posterior compartment, close to the fibula and FHL.', ex: 'The peroneal artery supplies the fibula free flap used in reconstruction.' },
      { x: 816, y: 1501, side: 'l', term: 'Gastrocnemius', note: 'Lateral head. Plantarflexes the ankle and flexes the knee. Tibial nerve, S1–S2.', ex: 'Silfverskiöld test: if ankle dorsiflexion improves with the knee bent, the tightness is in gastrocnemius (it crosses two joints).' },
      { x: 1172, y: 1588, side: 'b', term: 'Lateral sural cutaneous nerve', note: 'Sensory branch of the common peroneal nerve to the lateral calf; joins the medial sural nerve to form the sural nerve.', ex: 'Often labelled simply "lateral cutaneous nerve".' },
      { x: 1440, y: 1555, side: 'r', term: 'Small saphenous vein', note: 'Runs behind the lateral malleolus up the back of the calf to the popliteal vein, with the sural nerve beside it.', ex: 'The sural nerve here is the usual nerve for sensory NCS and nerve biopsy. Its SNAP is lost in length-dependent polyneuropathy but preserved in S1 radiculopathy, because the lesion is proximal to the dorsal root ganglion.' },
      { x: 1582, y: 1419, side: 'r', term: 'Medial sural cutaneous nerve', note: 'Sensory branch of the tibial nerve in the popliteal fossa; descends between the two heads of gastrocnemius.', ex: 'Sometimes mislabelled "median cutaneous nerve"; the standard name is medial sural cutaneous nerve.' },
      { x: 1722, y: 1293, side: 'r', term: 'Gastrocnemius', note: 'Medial head, the larger head. Plantarflexes the ankle and flexes the knee.', ex: '"Tennis leg" is usually a tear of the medial head at the musculotendinous junction: sudden calf pain on push-off.' },
      { x: 1771, y: 1180, side: 'r', term: 'Plantaris tendon', note: 'Small muscle with a long thin tendon between gastrocnemius and soleus. Weak plantarflexor; absent in some people.', ex: 'A common donor tendon graft; its rupture can mimic a calf tear.' },
      { x: 1813, y: 1075, side: 'r', term: 'Soleus', note: 'Plantarflexes the ankle (crosses one joint). Tibial nerve, S1–S2.', ex: 'Soleal venous sinuses drive the calf muscle pump; immobility after stroke or SCI stops the pump → stasis → DVT. In spastic equinus, tightness that stays with the knee bent points to soleus (botulinum toxin target).' },
      { x: 1803, y: 957, side: 'r', term: 'Flexor hallucis longus', note: 'Flexes the big toe; important for push-off. Tibial nerve.', ex: 'Its tendon runs under the sustentaculum tali. Tarsal tunnel order, front to back: Tom (tibialis posterior), Dick (FDL), And Very Nervous (artery, vein, nerve), Harry (FHL).' },
      { x: 1787, y: 890, side: 'r', term: 'Tibial nerve', note: 'Supplies both posterior compartments and the sole of the foot. L4–S3.', ex: 'Tarsal tunnel syndrome = tibial nerve compression behind the medial malleolus → burning sole pain and numbness. The ankle jerk (S1) tests this pathway.' },
      { x: 1766, y: 803, side: 'r', term: 'Posterior tibial vessels', note: 'Run with the tibial nerve; the artery is palpable behind the medial malleolus.', ex: 'Absent posterior tibial pulse in a diabetic foot → measure ABPI (falsely high with calcified vessels; use toe pressures).' },
      { x: 1677, y: 720, side: 'r', term: 'Flexor digitorum longus', note: 'Flexes toes 2 to 5; helps inversion and plantarflexion. Tibial nerve.', ex: 'FDL transfer is used to replace a failed tibialis posterior tendon in adult acquired flatfoot.' },
      { x: 1645, y: 519, side: 'r', term: 'Great saphenous vein and saphenous nerve', note: 'Superficial on the medial leg; the vein passes in front of the medial malleolus.', ex: 'The saphenous nerve is the terminal sensory branch of the femoral nerve (L3–4) to the medial leg; it can be injured in vein harvest or varicose vein surgery.' },
      { x: 1560, y: 413, side: 'r', term: 'Tibialis posterior', note: 'Main inverter; supports the medial arch. Tibial nerve, L4–L5.', ex: 'Tendon degeneration → arch collapse → adult acquired flatfoot ("too many toes", cannot single heel raise). Weak inversion with foot drop suggests an L5 root lesion rather than peroneal nerve palsy.' },
      { x: 1371, y: 302, side: 'r', term: 'Tibia', note: 'Weight-bearing bone; the anteromedial surface lies just under the skin.', ex: 'Tibial shaft fracture is the commonest cause of acute compartment syndrome; the subcutaneous surface explains frequent open fractures.' }
    ]
  }
];
