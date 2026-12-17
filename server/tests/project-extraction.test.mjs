import test from 'node:test'
import assert from 'node:assert/strict'
import {discover} from '../src/services/project-extraction.ts'
test('read all pages, group links and retain distinct projects', async()=>{
 const pages=['Weather app React','https://github.com/me/web https://github.com/me/api','Todo app https://github.com/me/web']
 const input={pages,resumeText:pages.join(' '),jobDescription:'React developer',selfDescription:''}
 const fake=async()=>JSON.stringify({matchScore:70,requirements:[{quote:'React',required:true},{quote:'Rust',required:true}],projects:[
 {name:'Weather',quotes:[pages[0],pages[1]],repos:['me/web','me/api','me/fake']},
 {name:'Todo',quotes:[pages[2]],repos:['me/web']}]})
 const r=await discover(input,fake)
 assert.equal(r.projects.length,2);assert.deepEqual(r.projects[0].resumeRefs,['p1','p2'])
 assert.equal(r.projects[0].sources.length,2);assert.equal(r.requirements.length,1)
 const empty=await discover(input,async()=>JSON.stringify({matchScore:0,requirements:[],projects:[]}))
 assert.equal(empty.projects.length,0)
})
