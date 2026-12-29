import { Group, Mesh, MeshBasicMaterial, RingGeometry, DoubleSide } from 'three'
import { Model, type P, paint } from './model.ts'

const hull='#cd3921', canopy='#1a364b', graphite='#1c2432', stripe='#eee6cf'
const tau=2*Math.PI
/** Mountain survey aircraft. Local forward axis is -Z. */
export class Aircraft {
  root=new Group()
  private rotor=new Group()
  private tail=new Group()
  constructor(){
    const k=new Model()
    // Longitudinal sections from nose to tail, with the belly below the skids' crossbars.
    const cabin = new Model().loft([[-2.54,.16,.156,0,.17],[-2.39,.576,.453,0,.21],
      [-2.13,.79,.69,0,.17],[-1.51,.958,.92,0,.05],[-.79,1.0,1.03,0,0],[.48,1.01,1.06],
      [1.35,.9,.97,0,-.047],[2.01,.66,.69,0,-.22],[2.65,.354,.39,0,-.43]],hull,24)
    k.add(cabin.build(),0xffffff,[0,0,0],[Math.PI/2,0,0])
    k.oval([0,.102,-1.42],[.988,.852,1.134],canopy,[.09,0,0],26)
    k.tube([[0,-.26,-2.51],[0,.14,-2.568],[0,.63,-2.29],[0,.923,-1.68],[0,.96,-.963]],.035,stripe)
    k.tube([[-.933,.08,-1.76],[-.708,-.202,-2.142],[0,-.281,-2.485],[.708,-.202,-2.142],[.933,.08,-1.76]],.045,hull,23)
    k.rod([0,.4,2.1],[0,.92,7.04],.44,hull,.136,16)
    k.plate([[0,-.14],[.77,1.71],[1.27,1.69],[.98,-1.31],[.59,-1.24],[.37,-.12]],.153,hull,[.068,.88,6.18],[0,-Math.PI/2,0])
    k.box([0,1.04,6.14],[3.16,.084,.62],hull,.035)
    k.box([0,.812,3.87],[.655,.214,.078],stripe,.032)
    for(let i=0;i<2;i++)k.rod([0,.80+i*.042,5.58+i*.41],[0,.816+i*.042,5.77+i*.41],.224,stripe,.214,12)
    for(const side of [-1,1]) {
      const s=side
      k.box([s*.955,.085,.174],[.12,1.407,1.79],hull,.055)
      k.box([s*1.024,.284,.25],[.029,.739,1.4],graphite,.031)
      for(const z of [-.083,.58])k.box([s*1.046,.306,z],[.03,.596,.591],canopy,.037)
      k.box([s*1.036,-.328,.92],[.048,.058,.253],graphite,.016)
      k.box([s*1.031,-.491,.172],[.02,.177,1.783],stripe)
      k.box([s*.936,.17,-1.195],[.106,.91,.63],canopy,.039)
      k.tube([[s*.89,-.33,-1.986],[s*.923,.413,-1.644],[s*.71,.796,-1.264],[s*.556,.928,-1.03]],.031,hull)
      k.rod([s*.39,.941,-.537],[s*.39,1.096,1.43],.325,'#484c51',.286,16)
      k.rod([s*.39,1.1,1.319],[s*.39,1.175,1.694],.248,graphite,.184,16)
      k.rod([s*.39,1.166,1.69],[s*.39,1.185,1.739],.149,'#080b12',.13,16)
      const runner:P[]=[[s*.949,-1.207,-2.14],[s*.975,-1.465,-1.64],[s*.99,-1.537,-.78],[s*.99,-1.542,1.89]]
      k.tube(runner,.065,graphite,16)
      for(const z of [-1.08,1.18])k.tube([[s*.385,-.671,z],[s*.787,-1.007,z],[s*.99,-1.5,z]],.056,graphite)
      k.rod([s*.93,-.88,-.88],[s*.93,-.88,.74],.032,'#94999c')
      k.oval([s*1.576,1.083,6.17],[.069,.071,.132],side<0?'#ba2514':'#198664')
      k.box([s*1.03,-.161,.72],[.021,.165,.165],stripe,.01)
      k.box([s*1.045,-.161,.72],[.023,.039,.135],hull)
      k.box([s*1.045,-.161,.72],[.023,.133,.041],hull)
      k.box([s*1.035,-.177,-.252],[.037,.117,.38],graphite,.014)
      k.box([s*1.055,-.16,-.252],[.031,.031,.305],'#afb7c2',.008)
      for(let i=0;i<9;i++){
        k.rod([s*1.013,-.64,-.614+.194*i],[s*1.03,-.64,-.614+.194*i],.014,'#919799',.012,6)
        k.box([s*.725,.795,.23+i*.087],[.068,.21,.037],graphite,.005,[.42,0,0])
      }
      k.rod([s*.584,-.48,-1.76],[s*1.16,-.65,-2.13],.023,graphite)
      k.oval([s*1.166,-.64,-2.134],[.098,.123,.046],graphite)
      k.tube([[s*.54,.742,-1.82],[s*.86,.27,-1.987],[s*.801,-.135,-2.027]],.026,graphite)
    }
    k.rod([0,-.65,1.08],[0,-1.516,1.616],.018,graphite,.008)
    k.rod([0,.65,2.58],[0,1.59,2.71],.014,graphite,.006)
    k.oval([0,1.455,1.018],[.081,.076,.092],'#ffe16c')
    k.rod([0,1.02,0],[0,1.826,0],.145,graphite,.093)
    k.rod([0,1.72,0],[0,1.843,0],.318,'#616977')
    k.oval([0,-.697,-1.89],[.142,.134,.118],stripe)
    const blades = new Model()
    for(let i=0;i<4;i++){
      const a=tau*i/4
      blades.box([Math.sin(a)*2.674,0,Math.cos(a)*2.674],[.247,.034,5.18],graphite,0,[0,a,.045])
      blades.box([Math.sin(a)*5.09,0,Math.cos(a)*5.09],[.252,.044,.164],'#ffb53b',0,[0,a,0])
    }
    const tail=new Model()
    tail.rod([-.29,0,0],[.29,0,0],.101,graphite)
    tail.box([0,0,0],[.055,.122,2.04],graphite)
    tail.box([0,0,0],[.055,2.04,.122],graphite)
    const material=paint(.43,.28)
    const body=k.mesh(material)
    body.castShadow=true
    this.rotor.position.y=1.841
    this.tail.position.set(.27,.9,7.01)
    this.rotor.add(blades.mesh(material))
    for(let j=0;j<4;j++){
      const blur=new Mesh(new RingGeometry(.37,5.25,40,1,j*Math.PI*.5,.65),
        new MeshBasicMaterial({color:graphite,opacity:.12,transparent:true,side:DoubleSide,depthWrite:false}))
      blur.rotation.x=Math.PI/2
      this.rotor.add(blur)
    }
    this.tail.add(tail.mesh(material))
    this.root.add(body,this.rotor,this.tail)
  }
  fly(t:number){
    this.rotor.rotation.y=t*33.4
    this.tail.rotation.x=t*64
    this.root.rotation.z=.063*Math.sin(t*1.2)
    this.root.rotation.x=-.073+.025*Math.sin(t*2.14)
  }
}
