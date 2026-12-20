import {writeFileSync} from 'node:fs';
import {scenarios} from '../worker/scenarios.js';
const quote=s=>"'"+String(s).replaceAll("'","''")+"'";
writeFileSync(new URL('../migrations/0002_seed.sql',import.meta.url),
 scenarios.map(s=>'INSERT OR REPLACE INTO incidents(id,data) VALUES('+quote(s.id)+','+quote(JSON.stringify(s))+');').join('\n')+'\n');
