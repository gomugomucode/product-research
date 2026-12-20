'use client'
import {LineChart, Line, ResponsiveContainer, XAxis, YAxis, Tooltip, CartesianGrid} from 'recharts'

type Point = {day:string; [metric:string]:string|number}
export default function Trend({data,metric}:{data:Point[], metric:string}){
  return <div className="mt-5 h-64 min-w-0">
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data}>
        <CartesianGrid stroke="#edf0fa" vertical={false}/>
        <XAxis dataKey="day" tickFormatter={v=>String(v).slice(5)} minTickGap={26}/>
        <YAxis width={80}/><Tooltip/>
        <Line type="linear" dataKey={metric} stroke="#5141cc" strokeWidth={3} dot={{r:3}}/>
      </LineChart>
    </ResponsiveContainer>
  </div>
}
