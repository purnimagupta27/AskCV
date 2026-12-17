import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewProject} from '../src/services/project-review.ts'
import {generateProjectReport} from '../src/services/project-report.ts'
const project={id:'demo',name:'Planner',resumeRefs:['p1'],sources:[],contribution:'filters',mode:'resume-only',consent:false}
const snapshots=[{repo:'example/planner',revision:'abc',folder:'',skipped:0,limitations:[],files:[{path:'app.ts',lines:['loadTasks()','saveTasks()']},{path:'store.ts',lines:['retry()']}]}]
const findings={observations:[{file:0,start:1,end:1,quote:'loadTasks()',observation:'loads tasks'}]}
test('reject an invented line and use verified evidence',async()=>{
 const code={...project,mode:'code'}
 await assert.rejects(reviewProject(code,snapshots,[],async()=>JSON.stringify({observations:[{...findings.observations[0],file:55}]})))
 const result=await reviewProject(code,snapshots,[],async name=>JSON.stringify(name==='observations'?findings:{gaps:[]}))
 assert(result.evidence.some(e=>e.locator.includes('app.ts#L1-L1')))
})
test('repair short technical batch and generate a week even with no gaps',async()=>{
 let attempts=0
 const review=await reviewProject(project,[],[],async()=>JSON.stringify({gaps:[]}))
 const fake=async name=>{
 if(name==='plan')return JSON.stringify({days:Array.from({length:7},(_,i)=>({focus:'practice '+i,tasks:['explain filters'],successCheck:'replay',gapIds:[],questionIds:['T1','B1']}))})
 return JSON.stringify({questions:Array.from({length:name==='technical' && !attempts++?9:10},(_,i)=>({question:name+' filters '+i,intention:'explain',answer:'sample',evidenceIds:[review.evidence[0].id]}))})
 }
 const r=await generateProjectReport(project,review,[],fake)
 assert.equal(attempts,2);assert.equal(r.review.gaps.length,0)
 assert.deepEqual(r.preparationPlan.map(d=>d.day),[1,2,3,4,5,6,7])
 assert.equal(new Set([...r.technicalQuestions,...r.behavioralQuestions].map(q=>q.question)).size,20)
 await assert.rejects(generateProjectReport(project,review,[],async()=> '{"questions":[]}'))
})
