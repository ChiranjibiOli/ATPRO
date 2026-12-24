import React from 'react';
import Svg, { Circle, G, Path, Rect, Ellipse } from 'react-native-svg';

// A terraced valley, drawn at the screen's native density.
export function Fieldscape() {
  return (
    <Svg viewBox="0 0 400 290" width="100%" height="100%" preserveAspectRatio="xMidYMax slice">
      <Rect width="400" height="290" fill="#DDEEE2" />
      <Circle cx="287" cy="78" r="49" fill="#FFBC62" />
      <Path
        d="M0 58h46q7-14 23-10q20-27 42 0q16-2 23 10h41M299 51h21q10-12 20-8q16-25 35 0q13-2 19 8h8"
        fill="#FAF9E9"
      />
      <Path
        d="M0 124L65 73 90 90 157 28 182 55 191 53 254 112 312 76 343 104 390 63 420 90V195H0Z"
        fill="#79A79A"
      />
      <Path
        d="M99 82L157 28 182 55 191 53 228 89 193 69 180 72 161 50 145 74 142 63 131 77 127 72ZM282 95L312 76 339 100 312 89 308 95 305 88Z"
        fill="#FFFFF5"
      />
      <Path d="M0 100L65 73 151 132 225 83 282 122 383 84 400 89V192H0Z" fill="#4F8877" />
      <Path d="M0 105Q76 113 160 158Q244 128 320 130L400 100V200H0Z" fill="#94BE72" />
      <Path d="M0 167Q160 164 271 130T400 119V291H0Z" fill="#D6E87E" />
      <Path
        d="M400 128Q290 128 100 186M400 141Q272 143 157 184M420 157Q324 155 197 189"
        fill="none"
        stroke="#A1C552"
        strokeWidth="6"
      />
      <Path d="M0 129Q130 144 308 232L0 254Z" fill="#39814E" />
      <Path
        d="M-10 139Q97 151 189 186M-10 153Q103 167 169 191M-10 170Q83 178 164 204"
        stroke="#89B54C"
        strokeWidth="6"
        fill="none"
      />
      {[34, 55, 302, 362, 382].map((x, i) => (
        <G key={x} transform={'translate(' + x + ' ' + [131, 137, 128, 120, 117][i] + ')'}>
          <Rect x="-1.6" y="-12" width="3" height="17" fill="#184B38" />
          <Ellipse cy="-19" rx={i % 2 ? 7 : 10} ry={i % 2 ? 15 : 22} fill="#18573E" />
        </G>
      ))}
      <G transform="translate(85 130)">
        <Path d="M0 0L14-12 29 0V15H0Z" fill="#FFEFBB" />
        <Path d="M29 0H52V15H29Z" fill="#E8B275" />
        <Path d="M-4 0L14-14H39L56 0H28L14-11L1 0Z" fill="#CC552D" />
        <Path d="M10 15V4H18V15M35 4H42V10H35Z" fill="#104536" />
      </G>
      <Path d="M400 178Q329 164 235 185T0 187V290H400Z" fill="#72AA53" />
      <Path
        d="M400 179C312 169 260 190 218 190C142 190 137 206 252 209C354 212 398 243 400 263V290H0V267C58 251 141 238 232 233C367 224 117 227 134 199C146 173 286 193 400 165Z"
        fill="#FFF0C8"
      />
      <G transform="translate(157 123)">
        <Ellipse cx="83" cy="95" rx="94" ry="6" fill="#D8AF7E" />
        <Path d="M6 82H169V92H6Z" fill="#123932" />
        {[19, 48, 77].map((x, i) => (
          <G key={x} transform={'translate(' + x + ' ' + (i === 1 ? 32 : 39) + ')'}>
            <Path d="M0 0Q-9-19 0-18L6-9Q11-31 17-19L15-8Q30-23 23-2Z" fill="#14533A" />
            <Circle cx="1" cy="1" r="8" fill="#EF6D34" />
            <Circle cx="14" cy="0" r="10" fill="#FBA93E" />
          </G>
        ))}
        <Rect x="3" y="39" width="97" height="42" rx="3" fill="#EA8833" />
        <Path d="M5 45H98M5 58H98M5 71H98" stroke="#FFB746" strokeWidth="9" />
        <Path d="M11 38V80M50 38V80M91 38V80" stroke="#C05829" strokeWidth="5" />
        <Path d="M103 81V27Q103 22 109 22H141Q149 22 151 29L161 52L174 58V85H103Z" fill="#F47239" />
        <Path d="M113 30H143L154 52H113Z" fill="#123F36" />
        <Path d="M117 33H133L149 49H117Z" fill="#65A698" />
        <Rect x="111" y="58" width="10" height="3.5" rx="1.5" fill="#13382F" />
        <Rect x="164" y="65" width="10" height="8" rx="2" fill="#FFEFCB" />
        <Rect x="162" y="81" width="16" height="7" rx="2" fill="#13382F" />
        {[34, 140].map((x) => (
          <G key={x}>
            <Circle cx={x} cy="84" r="16" fill="#15352F" />
            <Circle cx={x} cy="84" r="8" fill="#FFEDB9" />
            <Circle cx={x} cy="84" r="4" fill="#456758" />
          </G>
        ))}
      </G>
      <Path d="M0 215Q94 222 213 290H0ZM400 225Q335 225 236 290H400Z" fill="#175F45" />
      {[0, 25, 60, 100, 365, 390].map((x, i) => (
        <G key={x} transform={'translate(' + x + ' ' + [248, 226, 258, 275, 264, 240][i] + ')'}>
          <Path d="M0 29Q-21 23-23-3Q-2-1 1 17Q3-10 28-18Q32 11 0 29Z" fill={i % 2 ? '#0B4536' : '#328355'} />
          <Path d="M0 36Q1 16 17-4" fill="none" stroke="#96C865" strokeWidth="2" />
        </G>
      ))}
      <Path d="M0 261Q66 248 154 290H0ZM400 253Q361 244 290 290H400Z" fill="#0B4235" />
    </Svg>
  );
}
