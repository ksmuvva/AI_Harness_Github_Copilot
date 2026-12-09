namespace RequirementDrivenApi.Assets;

public static class AssetValidator
{
    public static bool IsNameValid(string? name)
    {
        return !string.IsNullOrWhiteSpace(name) && name.Length <= 100;
    }

    public static bool IsTagValid(string? tag)
    {
        if (tag is null || tag.Length != 8 || tag[0] != 'A' || tag[1] != '-')
        {
            return false;
        }

        var digitSum = 0;
        for (var index = 2; index < 7; index++)
        {
            if (!char.IsAsciiDigit(tag[index]))
            {
                return false;
            }

            digitSum += tag[index] - '0';
        }

        if (!char.IsAsciiDigit(tag[7]))
        {
            return false;
        }

        return tag[7] - '0' == digitSum % 10;
    }
}
