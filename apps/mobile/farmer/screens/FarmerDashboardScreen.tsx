import React,{useState} from 'react';
import { Text, View, Pressable } from 'react-native';
import { Plus, ChevronRight } from 'lucide-react-native';
import { farmerRequests } from '../api';
import { useFeed, useNav } from '../../src/navigation';
import { Button, c, LoadCard, Page, s, statusTone } from '../../src/components/ui';

const updates = {accepted:'Driver booked',proposed:'Awaiting reply',needs_shift:'Awaiting shift',declined:'Declined',unavailable:'Unavailable',expired:'Reschedule',withdrawn:'Invitation withdrawn'};
type Filter='all'|'pending'|'assigned'|'in_transit';
export function FarmerDashboardScreen(){
 const {go,token}=useNav(),feed=useFeed(()=>farmerRequests(token));
 const [filter,setFilter]=useState<Filter>('all');
 const requests=(feed.data?.requests??[]).filter(r=>['pending','assigned','in_transit'].includes(r.status)&&!r.archivedAt);
 const state=(r:typeof requests[number])=>r.driverUpdate?.rideStatus==='in_transit'?'in_transit':r.status;
 const counts=(f:Filter)=>requests.filter(r=>state(r)===f).length;
 const rows=requests.filter(r=>filter==='all'||state(r)===filter);
 return <Page root title="My harvest" feed={feed}>
 <Button icon={Plus} label="New pickup" onPress={()=>go({name:'form'})}/>
 <View style={{flexDirection:'row',gap:8}}>
 {([['pending','Pending'],['assigned','Assigned'],['in_transit','On ride']] as const).map(([value,label])=>{
 const tone=statusTone(value),selected=filter===value;
 return <Pressable key={value} accessibilityRole="button" accessibilityState={{selected}} onPress={()=>setFilter(selected?'all':value)}
 style={{flex:1,backgroundColor:tone.bg,borderColor:selected?tone.ink:tone.line,borderWidth:selected?2:1,borderRadius:15,padding:12,gap:3}}>
 <Text style={[s.title,{color:tone.ink,fontSize:25,lineHeight:31}]}>{counts(value)}</Text>
 <Text style={[s.tiny,{color:tone.ink}]}>{label}</Text>
 </Pressable>
 })}
 </View>
 <View style={s.between}><Text style={s.h}>{filter==='all'?'Active pickups':filter==='in_transit'?'On ride':filter==='assigned'?'Assigned':'Pending'} ({rows.length})</Text>
 {filter!=='all'?<Pressable onPress={()=>setFilter('all')} accessibilityRole="button"><Text style={[s.label,{color:c.green}]}>Show all</Text></Pressable>:null}</View>
 {!rows.length?<View style={s.card}><Text style={s.label}>{requests.length?'No pickups in this status':'No active pickups'}</Text><Text style={s.body}>{requests.length?'Choose another status above.':'Create a pickup to arrange transport for your produce.'}</Text></View>:null}
 {rows.map(r=><LoadCard key={r.id} compact displayStatus={r.status==='assigned'&&state(r)==='in_transit'?'on the way':r.status} item={{...r,pickupName:r.pickupAddress}} onPress={()=>go({name:'detail',id:r.id})}>
 {r.proposalCount?<Text style={[s.label,{color:c.green}]}>{r.proposalCount} pickup offer{r.proposalCount>1?'s':''} to review</Text>:null}
 {r.driverUpdate?<View style={s.group}><Text style={s.label}>{r.driverUpdate.name}</Text><Text style={s.tiny}>{r.driverUpdate.rideStatus==='in_transit'?(r.status==='in_transit'?'Produce loaded':'Driver on the way'):updates[r.driverUpdate.status]}</Text></View>:null}
 </LoadCard>)}
 <Pressable style={[s.card,s.between]} accessibilityRole="button" onPress={()=>go({name:'events'})}><View style={s.grow}><Text style={s.label}>Delivery history</Text><Text style={s.tiny}>Completed and cancelled pickups</Text></View><ChevronRight color={c.green} size={20}/></Pressable>
 </Page>
}
