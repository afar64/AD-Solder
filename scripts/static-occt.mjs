import { readFile } from 'node:fs/promises'

// Emscripten in @sunbox/occt-import-js 0.0.29 generates two JS call wrappers
// with the Function constructor. Use closures in the bundled worker so that
// the offline page can keep JavaScript string evaluation disabled.
export const staticOcct = {
  name: 'static-occt',
  setup(build) {
    build.onLoad({ filter: /occt-import-js\.js$/ }, async ({ path }) => {
      const old = await readFile(path, 'utf8')
      const start = old.indexOf('var closureArgs=[humanName,')
      const end = old.indexOf('return createNamedFunction(humanName,invokerFn)', start)
      const startMethod = old.indexOf('var functionBody=', old.indexOf('var __emval_get_method_caller='))
      const endMethod = old.indexOf('var functionName=', startMethod)
      if (start < 0 || end <= start || startMethod <= end || endMethod <= startMethod)
        throw Error('Check pinned OCCT bindings')
      const invoke = String.raw`
        const invokerFn=function(...args){
          const dtors=needsDestructorStack?[]:null
          const wires=[]
          const start=isClassMethodFunc?1:2
          for(let n=start;n<argTypes.length;n++){
            wires.push(argTypes[n].toWireType(dtors,n===1?this:args[n-2]))
          }
          const output=cppInvokerFunc(cppTargetFunc,...wires)
          if(dtors)runDestructors(dtors)
          else for(let n=start;n<argTypes.length;n++){
            const destroy=argTypes[n].destructorFunction
            if(destroy)destroy(wires[n-start])
          }
          if(returns)return argTypes[0].fromWireType(output)
        };
      `
      const call = String.raw`
        const invokerFunction=(obj,func,destructorsRef,address)=>{
          const values=[]
          for(const t of types){
            values.push(t.readValueFromPointer(address))
            address+=t.argPackAdvance
          }
          const output=kind===1?Reflect.construct(func,values):Reflect.apply(func,obj,values)
          if(!retType.isVoid)return emval_returnValue(retType,destructorsRef,output)
        };
      `
      return {
        contents:
          old.slice(0, start) + invoke + old.slice(end, startMethod) + call + old.slice(endMethod),
        loader: 'js',
      }
    })
  },
}
