import React from 'react';
import {View,Text} from 'react-native';
import type {FareShare,FareTotal} from '../auth/client';
import {km} from '../domain/forms';
import {c,s,Pair} from './ui';
export const npr=(value:number)=>'NPR '+value.toFixed(2);
export function FareShareDetails({fare,label='Your estimated fare',compact=false}:{fare:FareShare;label?:string;compact?:boolean}){
 return <View style={[s.group,{backgroundColor:c.white,borderRadius:14,padding:12,borderWidth:1,borderColor:c.line}]}>
 <Text style={s.tiny}>{label}</Text><Text style={[s.h,{color:c.green}]}>{npr(fare.share)}</Text>
 {!compact?<><Pair label="Load charge" value={npr(fare.loadCost)}/><Pair label={'Road · '+km(fare.carriedMeters)} value={npr(fare.distanceCost)}/><View style={s.line}/></>:null}
 <Pair label="Solo estimate" value={npr(fare.solo)}/>
 <Text style={[s.label,{color:fare.savings>=0?c.green:c.rust}]}>{fare.savings>=0?'Estimated saving ':'Additional shared cost '}{npr(Math.abs(fare.savings))}</Text>
 </View>
}
export function FareSummary({fare}:{fare:FareTotal}){
 return <View style={s.card}>
 <Text style={s.h}>Estimated shared fare</Text>
 <Text style={[s.title,{color:c.green}]}>{npr(fare.total)}</Text>
 <Pair label="Separate pickups" value={npr(fare.solo)}/>
 <Pair label={fare.savings>=0?'Estimated saving':'Additional shared cost'} value={npr(Math.abs(fare.savings))}/>
 <View style={s.line}/>
 <Pair label="Full vehicle load" value={npr(fare.fullLoad)}/>
 <Pair label="Road rate" value={npr(fare.rate)+'/km'}/>
 <Text style={s.tiny}>Empty drive to the first pickup is free. Road charges are shared by the load on board.</Text>
 </View>
}
