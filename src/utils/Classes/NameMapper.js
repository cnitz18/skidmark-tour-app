import apiNameMappings from '../apiNameMappings.json';

class NameMapper {
    static fromTrackId( trackId, tracklist ) {
        return tracklist?.find((t) => t.id === trackId)?.name;
        // switch(trackId){
        //     default:
        //         let defaultName = tracklist?.find((t) => t.id === trackId)?.name
        //         if( !defaultName ) return "<undefined>";
        //         return defaultName.split('_').map((seg) => {
        //             switch( seg ){
        //                 case 'GP':
        //                 case 'OVAL':
        //                 case 'RX':
        //                 case 'SCC':
        //                 case 'SHORT':
        //                 case 'SCB':
        //                     return seg;
        //                 case 'NC':
        //                     return 'No Chicane';
        //                 case 'RC':
        //                     return 'Road Course';
        //                 case 'NATL':
        //                 case 'Nat':
        //                     return 'National';
        //                 default:
        //                     return seg?.replace(/([A-Z])/g, ' $1').trim()
        //             }
        //         }).join(' ');
        // }
    }
    static fromVehicleId( vehicleId, vehicleList ){
        return vehicleList?.find((v) => v.id === vehicleId)?.name ?? "N/A";
    }
    /**
     * Returns the public path to the vehicle's image, e.g.
     *   /vehicle_classes/GT3_Gen2/BMW%20M4%20GT3.png
     * Returns null if the vehicle is not found or has no class.
     */
    static vehicleImagePath( vehicleId, vehicleList ){
        const vehicle = vehicleList?.find((v) => v.id === vehicleId);
        if (!vehicle?.class || !vehicle?.name) return null;
        const safeName = vehicle.name.replace(/[<>:"/\\|?*]/g, '_').trim();
        return `/vehicle_classes/${encodeURIComponent(vehicle.class)}/${encodeURIComponent(safeName)}.png`;
    }
    static fromVehicleClassId( vehicleClassId, classList, customMessage = "<undefined>" ){
        return classList?.find((v) => v.value === vehicleClassId)?.name ?? customMessage;
        // .replaceAll('Cat','Caterham')
        // .replaceAll('F-','Formula ')
        // .replaceAll('_',' ');
        // switch(mappedName){
        //     case "GT1":
        //     case "GT3":
        //     case "GT3 Gen2":
        //     case "GT4":
        //     case "GT5":
        //     case "LMDh":
        //     case "RX":
        //     case "DPI":
        //     case "TSICup":
        //         return mappedName;
        //     case "GTOpen":
        //         return "GT Open";
        //     default:
        //         return mappedName?.replace(/([A-Z])/g, ' $1').trim() ?? "<undefined>";
        // }
    }
    static positionFromNumber(n) {
        var s = ["th", "st", "nd", "rd"],
            v = n % 100;
        return n + (s[(v - 20) % 10] || s[v] || s[0]);
    }
    static fromWeatherSlot(slot, enums){
        let weatherList = enums.weather?.list;
        return weatherList?.find((w) => w.value === slot)?.name;
    }
    
    // API name string-based lookups (e.g., "Opala86" -> "Opala 86")
    static fromVehicleApiName(apiName) {
        return apiNameMappings.vehicles?.[apiName] ?? apiName;
    }

    static fromVehicleClassApiName(apiName) {
        return apiNameMappings.vehicleClasses?.[apiName] ?? apiName;
    }
    
    static fromTrackApiName(apiName) {
        return apiNameMappings.tracks?.[apiName] ?? apiName;
    }

    // Assetto Corsa track/car identifiers are raw strings (e.g. "ks_mazda_mx5_cup"),
    // not numeric ids — no curated reference list yet, just prettify the raw key.
    static fromAcTrackName(trackName) {
        if (!trackName) return "Unknown Track";
        return trackName
            .replace(/^ks_/, "")
            .split(/[_-]/)
            .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
            .join(" ");
    }

    static fromAcCarModel(carModel) {
        if (!carModel) return "Unknown Car";
        return carModel
            .replace(/^ks_/, "")
            .split(/[_-]/)
            .map((seg) => seg.charAt(0).toUpperCase() + seg.slice(1))
            .join(" ");
    }

    // Game-aware track display name for a league schedule/race entry. AMS2 races carry
    // a numeric `track` id (looked up against lists.tracks.list); AC races carry a raw
    // string `track_name` directly on the entry.
    static trackNameForLeagueRace(race, league, lists) {
        if (league?.game === "AC") {
            return NameMapper.fromAcTrackName(race?.track_name);
        }
        return NameMapper.fromTrackApiName(NameMapper.fromTrackId(race?.track, lists?.tracks?.list)) || "Unknown Track";
    }
}
export default NameMapper;