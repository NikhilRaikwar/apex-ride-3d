export const weatherPresets=['auto','morning','night','storm','fog','snow']
export const validWeather=value=>weatherPresets.includes(value)?value:'auto'
