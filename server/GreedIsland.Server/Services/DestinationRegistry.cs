using GreedIsland.Server.Models;

namespace GreedIsland.Server.Services;

/// <summary>
/// Authoritative registry of Greed Island towns, landmarks & combat arenas matching src/domain/world/island.ts.
/// </summary>
public sealed class DestinationRegistry
{
    public const string StartingTownId = "starting_plaza";

    private static readonly WorldTownDto[] Towns =
    [
        new() { Id = "starting_plaza", Name = "Antokiba (Hometown)", X = 0, Y = 2.35, Z = 0, Radius = 48 },
        new() { Id = "masadora_city", Name = "Masadora", X = -320, Y = 3.2, Z = 260, Radius = 46 },
        new() { Id = "soufrabi_port", Name = "Soufrabi Port", X = 520, Y = 4.2, Z = 310, Radius = 44 },
        new() { Id = "limeiro_castle", Name = "Limeiro Fortress", X = -480, Y = 14.5, Z = -340, Radius = 44 },
        new() { Id = "crystal_peak", Name = "Crystal Peak", X = 490, Y = 65.0, Z = -390, Radius = 48 },
        new() { Id = "forest_shrine", Name = "Aiai Forest Shrine", X = 35, Y = 3.5, Z = 510, Radius = 38 },
        new() { Id = "ancient_ruins", Name = "Rubicuta Ruins", X = -220, Y = 6.0, Z = -490, Radius = 40 },
        new() { Id = "emerald_cliffs", Name = "Emerald Cliffs", X = -560, Y = 16.0, Z = 120, Radius = 34 },
        new() { Id = "sunspire_harbor", Name = "Dorias Village", X = 410, Y = 4.5, Z = 40, Radius = 36 },
        new() { Id = "grand_colosseum", Name = "Grand Duel Colosseum", X = 175, Y = 2.6, Z = -140, Radius = 44 },
        new() { Id = "crimson_crucible", Name = "Crimson Crucible Arena", X = 320, Y = 11.5, Z = -280, Radius = 38 },
        new() { Id = "sunken_trial_arena", Name = "Sunken Ruins Arena", X = -290, Y = 3.2, Z = -290, Radius = 38 },
    ];

    public WorldTownDto[] GetAllTowns() => Towns;

    public WorldTownDto? GetTownById(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return null;
        return Towns.FirstOrDefault(t => string.Equals(t.Id, id.Trim(), StringComparison.OrdinalIgnoreCase));
    }

    public WorldTownDto? FindTownAtPosition(double x, double z)
    {
        foreach (var town in Towns)
        {
            var dist = Math.Sqrt((x - town.X) * (x - town.X) + (z - town.Z) * (z - town.Z));
            if (dist <= town.Radius + 4.0)
            {
                return town;
            }
        }
        return null;
    }
}
