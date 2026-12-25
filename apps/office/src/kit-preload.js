import {MODEL,preloadModel} from './model-loader.js';

const VILLAGE_MODELS=[
  'k_fountain','k_stall_red','k_stall_green','k_banner_red','k_banner_green','k_lantern','k_cart','k_bench',
  'b_staff','b_research','b_plan','b_dev','b_qa','b_cs','b_safety','b_review','b_pay','b_misc','b_archive',
  'stage_a','stage_b','scaffold','knight','mage','barbarian','rogue','rogue_hooded','skel_minion',
  'skel_warrior','skel_mage','castle','tavern','market','well','home_a','home_b','church','barracks','tent',
  'mine','blacksmith','tower','gate','windmill','hex_grass','trees_a','trees_b','tree','mountain','hills',
  'rock','cloud','barrel','crate','flag','weaponrack','target','sack','h_hex_water',
];

for(const name of VILLAGE_MODELS)preloadModel(MODEL(name));
