import test from 'node:test'
import assert from 'node:assert/strict'
import {audioPeaks,draggedTime,lineWindow,rulerTicks} from '../public/character-timeline.js'

test('timeline allows lead-in and a late release, clipped to the track',()=>{
 assert.deepEqual(lineWindow([350,2100],3000),{from:0,to:3000})
 const range=lineWindow([5920,6430,13710],266870)
 assert.deepEqual(range,{from:5120,to:14910})
 assert.equal(draggedTime(6430,10,979,range),6530)
 assert.equal(draggedTime(6430,10,1958,range),6480)
 assert.equal(draggedTime(6430,-2000,979,range),5120)
 assert.equal(draggedTime(13710,2400,979,range),14910)
})
test('ruler keeps timestamps legible on narrow tracks and across minute changes',()=>{
 const ticks=rulerTicks(56700,64100,500)
 assert.ok(ticks.some(t=>t.label==='01:00.00'))
 assert.ok(ticks.every((tick,i)=>!i||tick.x-ticks[i-1].x>=71))
})
test('waveform uses peaks from both channels and preserves silent regions',()=>{
 const channels=[[0,.5,0,0,0,0],[0,0,0,0,-.8,0]]
 const peaks=audioPeaks({duration:.015,sampleRate:400,numberOfChannels:2,getChannelData:i=>channels[i]})
 assert.deepEqual(peaks,new Float32Array([.5,0,.8]))
})
